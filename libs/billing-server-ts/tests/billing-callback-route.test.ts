import { afterEach, describe, expect, it } from 'bun:test';
import { BillingCallbackRoutes } from '@libs/billing-server-ts/billing-callback-route';
import { reconcileBillingCallback } from '@libs/billing-server-ts/reconcile-billing-callback';
import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { context, metrics, propagation, trace } from '@opentelemetry/api';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
} from '@opentelemetry/sdk-metrics';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-base';
import type {
  CallbackResult,
  MembershipBilling,
  OpenPortalInput,
  ReadCallbackInput,
  StartCheckoutInput,
  StartCheckoutResult,
} from '@pkgs/billing-root-shared-ts/membership';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { createWorkerTelemetry } from '@pkgs/observability-root-server-ts/worker-worker';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { openBillingDb } from './billing-db';

const NOW = 1_700_000_000_000;

class StubBilling implements MembershipBilling {
  cancelMembership(): Promise<void> {
    return Promise.reject(new Error('cancellation is outside this fixture'));
  }
  async closeCheckouts(): Promise<null> {
    return null;
  }
  async readLiveMembership(): Promise<null> {
    return null;
  }

  readPayments() {
    return Promise.resolve([]);
  }
  refundPayment(): Promise<void> {
    return Promise.reject(new Error('refund is outside this fixture'));
  }
  readonly provider = 'stub';
  constructor(private readonly result: CallbackResult) {}

  startCheckout(_input: StartCheckoutInput): Promise<StartCheckoutResult> {
    return Promise.resolve({
      kind: 'checkout',
      customerId: 'cus_new',
      url: 'https://pay.test',
    });
  }

  openPortal(_input: OpenPortalInput): Promise<{ readonly url: string }> {
    return Promise.resolve({ url: 'https://portal.test' });
  }

  async listMemberships() {
    return { memberships: [], cursor: null };
  }

  readMembership(): Promise<null> {
    return Promise.resolve(null);
  }

  readPaidCheckout(): Promise<null> {
    return Promise.resolve(null);
  }

  readCallback(_input: ReadCallbackInput): Promise<CallbackResult> {
    return Promise.resolve(this.result);
  }
}

function providersOf(adapter: MembershipBilling) {
  return createMembershipProviders({
    all: [adapter],
    checkout: adapter.provider,
  });
}

type Notified = { accountId: string; tables: readonly string[] };

async function deps(
  result: CallbackResult,
  ownerId: string | null,
  overrides: Partial<Omit<BillingRouteDeps, 'billing'>> & {
    readonly billing?: MembershipBilling | null;
  } = {}
): Promise<BillingRouteDeps & { readonly db: SqlClient }> {
  const db = await openBillingDb();
  let ids = 0;
  if (ownerId !== null)
    await db.run(
      sql`INSERT INTO auth_external_accounts (id, user_id, provider, external_id) VALUES (${'link'}, ${ownerId}, ${'billing:stub'}, ${'cus_1'})`
    );
  const { billing: adapter, ...rest } = overrides;
  return {
    db,
    getSqlClient: () => db,
    createId: () => `id-${String(++ids)}`,
    clock: { now: () => NOW },
    log: createNoopLogger(),
    notifyUser: () => Promise.resolve(),
    ...rest,
    billing:
      adapter === null ? null : providersOf(adapter ?? new StubBilling(result)),
  };
}

async function eventRows(db: SqlClient) {
  return db.query(
    sql<{
      status: string;
      attempts: number;
      source: string;
    }>`SELECT status, attempts, source FROM sync_engine_external_events`
  );
}

async function subscriptionRows(db: SqlClient) {
  return db.query(
    sql<{
      id: string;
      account_id: string;
      price_key: string;
      status: string;
    }>`SELECT id, account_id, price_key, status FROM billing_subscriptions`
  );
}

const CHANGE: Extract<CallbackResult, { kind: 'membership' }> = {
  kind: 'membership',
  provider: 'stub',
  customerId: 'cus_1',
  subscriptionId: 'sub_1',
  offerPriceKey: 'subscription_monthly',
  membership: {
    status: 'active',
    periodEndMs: NOW + 1000,
    endsAtPeriodEnd: true,
  },
};

function post(app: ReturnType<BillingCallbackRoutes['build']>) {
  return app.request('/billing/callback/stub', {
    method: 'POST',
    headers: { 'stub-signature': 'sig' },
    body: '{}',
  });
}

function routesOf(routeDeps: BillingRouteDeps) {
  return new BillingCallbackRoutes({
    billing: routeDeps.billing,
    clock: routeDeps.clock,
    log: routeDeps.log,
    reconcile: reconcileBillingCallback(routeDeps),
  });
}

describe('BillingCallbackRoutes', () => {
  it('returns 503 when billing is not configured', async () => {
    const app = routesOf(
      await deps(CHANGE, 'acc_1', { billing: null })
    ).build();
    expect((await post(app)).status).toBe(503);
  });

  it('rejects an unverified callback without recording it', async () => {
    const d = await deps({ kind: 'unverified' }, 'acc_1');
    const app = routesOf(d).build();
    const res = await post(app);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid callback signature' });
    expect(await eventRows(d.db)).toEqual([]);
  });

  it('acknowledges an ignored callback without recording or writing', async () => {
    const d = await deps({ kind: 'ignored' }, 'acc_1');
    const res = await post(routesOf(d).build());
    expect(res.status).toBe(200);
    expect(await eventRows(d.db)).toEqual([]);
  });
});

describe('BillingCallbackRoutes, verified deliveries', () => {
  it('keeps an event for an unlinked provider customer so a later link can apply it', async () => {
    const notified: string[] = [];
    const d = await deps(CHANGE, null, {
      notifyUser: (accountId) => {
        notified.push(accountId);
        return Promise.resolve();
      },
    });
    const res = await post(routesOf(d).build());
    expect(res.status).toBe(200);
    expect(await eventRows(d.db)).toEqual([
      { status: 'received', attempts: 1, source: 'billing:stub' },
    ]);
    expect(notified).toEqual([]);
    expect(await subscriptionRows(d.db)).toEqual([]);
  });

  it('records a delivery once however often the provider repeats it', async () => {
    const d = await deps(CHANGE, 'acc_1');
    const app = routesOf(d).build();
    expect((await post(app)).status).toBe(200);
    expect((await post(app)).status).toBe(200);
    expect(await eventRows(d.db)).toEqual([
      { status: 'processed', attempts: 1, source: 'billing:stub' },
    ]);
  });

  it('projects a resolved change and notifies the owning account', async () => {
    const notified: Notified[] = [];
    const d = await deps(CHANGE, 'acc_1', {
      notifyUser: (accountId, _label, tables) => {
        notified.push({ accountId, tables });
        return Promise.resolve();
      },
    });
    const res = await post(routesOf(d).build());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(await subscriptionRows(d.db)).toEqual([
      {
        id: 'stub:sub_1',
        account_id: 'acc_1',
        price_key: 'subscription_monthly',
        status: 'active',
      },
    ]);
    expect(notified).toEqual([
      { accountId: 'acc_1', tables: ['billing_subscriptions'] },
    ]);
  });
});

async function driveEveryCallbackOutcome(): Promise<void> {
  const refused = routesOf(await deps({ kind: 'unverified' }, 'acc_1')).build();
  expect((await post(refused)).status).toBe(400);
  expect((await post(refused)).status).toBe(400);
  const accepted = routesOf(await deps(CHANGE, 'acc_1')).build();
  expect((await post(accepted)).status).toBe(200);
  const crossedDeps = await deps({ ...CHANGE, provider: 'other' }, 'acc_1');
  const crossed = routesOf(crossedDeps).build();
  expect((await post(crossed)).status).toBe(500);
  expect(await eventRows(crossedDeps.db)).toEqual([]);
  const unreachable = routesOf({
    ...(await deps(CHANGE, 'acc_1')),
    getSqlClient: () => {
      throw new Error('database unreachable');
    },
  }).build();
  expect((await post(unreachable)).status).toBe(500);
  expect(
    (
      await refused.request('/billing/callback/unknown', {
        method: 'POST',
        body: '{}',
      })
    ).status
  ).toBe(404);
}

function callbackPoints(exporter: InMemoryMetricExporter) {
  return (
    exporter
      .getMetrics()
      .flatMap((r) => r.scopeMetrics.flatMap((m) => m.metrics))
      .find((m) => m.descriptor.name === 'billing.callbacks')?.dataPoints ?? []
  );
}

describe('BillingCallbackRoutes outcomes', () => {
  afterEach(() => {
    metrics.disable();
    trace.disable();
    propagation.disable();
    context.disable();
  });

  // regression: billing-callback-rejections-uncounted
  it('counts refused and failed callbacks for the environment', async () => {
    const exporter = new InMemoryMetricExporter(
      AggregationTemporality.CUMULATIVE
    );
    const runtime = createWorkerTelemetry({
      serviceName: 'billing-callback-test',
      serviceVersion: '1',
      environment: 'staging',
      buildSha: 'abc',
      exporter: new InMemorySpanExporter(),
      metricExporter: exporter,
    });
    await driveEveryCallbackOutcome();
    await runtime.forceFlush();
    const points = callbackPoints(exporter);
    expect(
      Object.fromEntries(
        points.map((p) => [p.attributes['app.outcome'], p.value])
      )
    ).toEqual({
      unverified: 2,
      accepted: 1,
      failed: 2,
      unknown_provider: 1,
    });
    expect(
      points.every(
        (p) => p.attributes['deployment.environment.name'] === 'staging'
      )
    ).toBe(true);
    await runtime.shutdown();
  });
});
