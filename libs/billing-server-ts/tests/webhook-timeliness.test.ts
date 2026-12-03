import { afterEach, expect, test } from 'bun:test';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { BillingApp } from '@libs/billing-server-ts/billing-app';
import { recordReconciliationRound } from '@libs/billing-server-ts/reconciliation-metrics';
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
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';

const NOW = Date.parse('2026-10-01T00:00:00.000Z');

afterEach(() => {
  metrics.disable();
  trace.disable();
  propagation.disable();
  context.disable();
});

const RENEWED: CallbackResult = {
  kind: 'membership',
  provider: 'stub',
  customerId: 'cus_alice',
  subscriptionId: 'sub_alice',
  offerPriceKey: 'subscription_monthly',
  membership: {
    status: 'active',
    periodEndMs: NOW + 30 * 86_400_000,
    endsAtPeriodEnd: false,
  },
};

function stubProvider(): MembershipBilling {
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
    readCallback: async () => RENEWED,
  };
}

function telemetry() {
  const exporter = new InMemoryMetricExporter(
    AggregationTemporality.CUMULATIVE
  );
  const runtime = createWorkerTelemetry({
    serviceName: 'webhook-timeliness-test',
    serviceVersion: '1',
    environment: 'staging',
    buildSha: 'abc',
    exporter: new InMemorySpanExporter(),
    metricExporter: exporter,
  });
  const points = async (name: string) => {
    await runtime.forceFlush();
    return (
      exporter
        .getMetrics()
        .flatMap((r) => r.scopeMetrics.flatMap((m) => m.metrics))
        .find((m) => m.descriptor.name === name)
        ?.dataPoints.map(
          (p) =>
            `${String(p.attributes['app.outcome'] ?? '')}=${String(p.value)}`
        )
        .sort() ?? []
    );
  };
  return { runtime, points };
}

test('a webhook that changes the membership is first; repeating it after the change is late', async () => {
  const { runtime, points } = telemetry();
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  try {
    await reconcileSqliteSchema(
      db,
      registerTables([...AUTH_TABLES, ...BILLING_TABLES])
    );
    await reconcileSqliteSchema(db, syncEngineServerSchema);
    await reconcileOutbox(db);
    let ids = 0;
    const createId = () => `id-${++ids}`;
    await new CustomerLinks(db).link({
      accountId: 'alice',
      provider: 'stub',
      customerId: 'cus_alice',
      now: () => NOW,
      createId,
    });
    const app = new BillingApp({
      getSqlClient: () => db,
      clock: { now: () => NOW },
      createId,
      log: createNoopLogger(),
      billing: createMembershipProviders({
        all: [stubProvider()],
        checkout: 'stub',
      }),
      notifyUser: async () => {},
    }).build();
    for (const delivery of [1, 2])
      expect(
        (
          await app.request('/billing/callback/stub', {
            method: 'POST',
            body: JSON.stringify({ delivery }),
          })
        ).status
      ).toBe(200);
    expect(await points('billing.webhook.timeliness')).toEqual([
      'first=1',
      'late=1',
    ]);
  } finally {
    await db.disconnect();
    await runtime.shutdown();
  }
});

test('a reconciliation round reports its ages in seconds, never a negative backlog, and no age it does not know', async () => {
  const { runtime, points } = telemetry();
  try {
    recordReconciliationRound({
      outcome: 'provider_unavailable',
      backlog: -3,
      oldestUnreconciledAgeMs: 120_000,
      lastFullScanAgeMs: Number.NaN,
      providerUnavailableMs: 1_800_000,
    });
    expect(await points('billing.reconciliation.rounds')).toEqual([
      'provider_unavailable=1',
    ]);
    expect(await points('billing.reconciliation.backlog')).toEqual(['=0']);
    expect(await points('billing.reconciliation.oldest.age')).toEqual(['=120']);
    expect(await points('billing.reconciliation.scan.age')).toEqual([]);
    expect(await points('billing.provider.unavailable')).toEqual(['=1800']);
  } finally {
    await runtime.shutdown();
  }
});
