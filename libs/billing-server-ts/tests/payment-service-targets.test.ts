import { afterEach, expect, test } from 'bun:test';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { BillingApp } from '@libs/billing-server-ts/billing-app';
import { registerPaymentAccessCheck } from '@libs/billing-server-ts/payment-access-consumer';
import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { context, metrics, propagation, trace } from '@opentelemetry/api';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
} from '@opentelemetry/sdk-metrics';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-base';
import type {
  CallbackResult,
  MembershipBilling,
} from '@pkgs/billing-root-shared-ts/membership';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { createWorkerTelemetry } from '@pkgs/observability-root-server-ts/worker-worker';
import { createServiceRecorder } from '@pkgs/observability-root-shared-ts/experience-metrics';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import { syncOutboxSubscriptions } from '@pkgs/outbox-shared-ts/subscriptions';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { syncEngineExternalEvents } from '@pkgs/sync-engine-shared-ts/tables';

const PAID = Date.parse('2026-10-01T00:00:00.000Z');

afterEach(() => {
  metrics.disable();
  trace.disable();
  propagation.disable();
  context.disable();
});

function stubProvider(read: () => Promise<CallbackResult>): MembershipBilling {
  const outside = () => Promise.reject(new Error('outside this fixture'));
  return {
    provider: 'stub',
    startCheckout: outside,
    openPortal: outside,
    cancelMembership: outside,
    refundPayment: outside,
    readMembership: async () => null,
    listMemberships: async () => ({ memberships: [], cursor: null }),
    readPaidCheckout: async () => null,
    closeCheckouts: async () => null,
    readLiveMembership: async () => null,
    readPayments: async () => [],
    readCallback: read,
  };
}

const PAYMENT: CallbackResult = {
  kind: 'payments',
  provider: 'stub',
  customerId: 'cus_alice',
  paidAtMs: PAID,
};

const UNVERIFIED: () => Promise<CallbackResult> = async () => ({
  kind: 'unverified',
});

async function openBilling() {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  await reconcileSqliteSchema(
    db,
    registerTables([
      ...AUTH_TABLES,
      ...BILLING_TABLES,
      syncEngineExternalEvents,
    ])
  );
  await reconcileOutbox(db);
  let ids = 0;
  const createId = () => `id-${++ids}`;
  await new CustomerLinks(db).link({
    accountId: 'alice',
    provider: 'stub',
    customerId: 'cus_alice',
    now: () => PAID,
    createId,
  });
  return { db, createId };
}

function appFor(
  db: SqlClient,
  provider: MembershipBilling,
  nowMs: number,
  createId: () => string
) {
  return new BillingApp({
    getSqlClient: () => db,
    clock: { now: () => nowMs },
    createId,
    log: createNoopLogger(),
    billing: createMembershipProviders({ all: [provider], checkout: 'stub' }),
    notifyUser: async () => {},
  })
    .build()
    .onError((error, ctx) => ctx.json({ error: error.message }, 500));
}

const callback = (app: ReturnType<typeof appFor>, provider = 'stub') =>
  app.request(`/billing/callback/${provider}`, {
    method: 'POST',
    body: '{}',
  });

async function grantAccess(db: SqlClient, atMs: number) {
  const at = new Date(atMs).toISOString();
  await db.run(sql`
    INSERT INTO billing_subscriptions (id, created_at, updated_at, account_id, provider, provider_subscription_id, status)
    VALUES (${'stub:sub_alice'}, ${at}, ${at}, ${'alice'}, ${'stub'}, ${'sub_alice'}, ${'active'})
  `);
}

async function judgePayment(args: {
  readonly confirmedAt: number;
  readonly grantedAt: number | null;
  readonly checkedAt: number;
}): Promise<string[]> {
  const { db, createId } = await openBilling();
  try {
    const counted: string[] = [];
    const registry = new OutboxConsumerRegistry();
    registerPaymentAccessCheck(registry, () =>
      createServiceRecorder((_value, dimensions) => {
        counted.push(
          `${dimensions['app.service.target']}:${dimensions['app.outcome']}`
        );
        return true;
      })
    );
    await syncOutboxSubscriptions(db, {
      clock: { now: () => PAID },
      registry,
    });
    if (args.grantedAt !== null && args.grantedAt <= args.confirmedAt)
      await grantAccess(db, args.grantedAt);
    const provider = stubProvider(async () => PAYMENT);
    const app = appFor(db, provider, args.confirmedAt, createId);
    expect((await callback(app)).status).toBe(200);
    expect((await callback(app)).status).toBe(200);
    if (args.grantedAt !== null && args.grantedAt > args.confirmedAt)
      await grantAccess(db, args.grantedAt);
    await drainOutbox({
      db,
      clock: { now: () => args.checkedAt },
      createId,
      registry,
    });
    return counted;
  } finally {
    await db.disconnect();
  }
}

test('an account that already has access when the payment is confirmed is judged then', async () => {
  expect(
    await judgePayment({
      confirmedAt: PAID + 3_000,
      grantedAt: PAID - 86_400_000,
      checkedAt: PAID + 3_000,
    })
  ).toEqual(['access-after-payment:good']);
});

test('a confirmation that arrives later than thirty seconds after paying is bad', async () => {
  expect(
    await judgePayment({
      confirmedAt: PAID + 31_000,
      grantedAt: PAID - 86_400_000,
      checkedAt: PAID + 31_000,
    })
  ).toEqual(['access-after-payment:bad']);
});

test('access granted within thirty seconds of paying is good', async () => {
  expect(
    await judgePayment({
      confirmedAt: PAID + 2_000,
      grantedAt: PAID + 10_000,
      checkedAt: PAID + 60_000,
    })
  ).toEqual(['access-after-payment:good']);
});

test('access granted later than thirty seconds after paying is bad', async () => {
  expect(
    await judgePayment({
      confirmedAt: PAID + 2_000,
      grantedAt: PAID + 45_000,
      checkedAt: PAID + 60_000,
    })
  ).toEqual(['access-after-payment:bad']);
});

test('a payment whose account never got access is bad', async () => {
  expect(
    await judgePayment({
      confirmedAt: PAID + 2_000,
      grantedAt: null,
      checkedAt: PAID + 60_000,
    })
  ).toEqual(['access-after-payment:bad']);
});

test('the check waits until thirty seconds after paying', async () => {
  expect(
    await judgePayment({
      confirmedAt: PAID + 2_000,
      grantedAt: null,
      checkedAt: PAID + 29_000,
    })
  ).toEqual([]);
});

function startTelemetry(exporter: InMemoryMetricExporter) {
  return createWorkerTelemetry({
    serviceName: 'payment-service-targets-test',
    serviceVersion: '1',
    environment: 'staging',
    buildSha: 'abc',
    exporter: new InMemorySpanExporter(),
    metricExporter: exporter,
  });
}

async function confirmEveryAnswer(
  db: SqlClient,
  createId: () => string
): Promise<void> {
  const answers: Array<() => Promise<CallbackResult>> = [
    UNVERIFIED,
    async () => ({ kind: 'ignored' }),
    async () => PAYMENT,
    async () => {
      throw new Error('provider unreachable');
    },
  ];
  for (const answer of answers)
    await callback(appFor(db, stubProvider(answer), PAID, createId));
  await callback(
    appFor(db, stubProvider(UNVERIFIED), PAID, createId),
    'unknown'
  );
}

function handledPoints(exporter: InMemoryMetricExporter): string[] | undefined {
  return exporter
    .getMetrics()
    .flatMap((r) => r.scopeMetrics.flatMap((m) => m.metrics))
    .find((m) => m.descriptor.name === 'app.service.target')
    ?.dataPoints.map(
      (p) =>
        `${String(p.attributes['app.service.target'])}:${String(p.attributes['app.outcome'])}=${p.value}`
    );
}

test('every confirmation counts as handled unless the app failed it', async () => {
  const exporter = new InMemoryMetricExporter(
    AggregationTemporality.CUMULATIVE
  );
  const runtime = startTelemetry(exporter);
  const { db, createId } = await openBilling();
  try {
    await confirmEveryAnswer(db, createId);
    await runtime.forceFlush();
    expect(handledPoints(exporter)?.sort()).toEqual([
      'payment-confirmation-handled:bad=1',
      'payment-confirmation-handled:good=3',
    ]);
  } finally {
    await db.disconnect();
    await runtime.shutdown();
  }
});
