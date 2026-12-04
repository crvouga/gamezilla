import { afterEach, describe, expect, test } from 'bun:test';
import {
  CHECKOUT_OPEN_MS,
  CHECKOUT_SETTLEMENT_GRACE_MS,
  recordPendingCheckout,
} from '@libs/billing-shared-ts/checkout-settlement';
import { context, metrics, propagation, trace } from '@opentelemetry/api';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
} from '@opentelemetry/sdk-metrics';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-base';
import { createWorkerTelemetry } from '@pkgs/observability-root-server-ts/worker-worker';
import {
  PROVIDER_UNAVAILABLE_METRIC,
  RECONCILIATION_BACKLOG_METRIC,
  RECONCILIATION_OLDEST_AGE_METRIC,
  RECONCILIATION_ROUNDS_METRIC,
  RECONCILIATION_SCAN_AGE_METRIC,
} from '@pkgs/observability-root-shared-ts/billing-metrics';
import {
  DAY_MS,
  DISCOVERY_NOW_MS,
  type DiscoveryWorld,
  MINUTE_MS,
  openDiscoveryWorld,
} from './membership-discovery-fixture';

const HOUR_MS = 60 * MINUTE_MS;

type ExportedMetrics = ReturnType<InMemoryMetricExporter['getMetrics']>;

function scopedMetricsOf(resource: ExportedMetrics[number]) {
  return resource.scopeMetrics.flatMap((m) => m.metrics);
}

function reportedMetricsOf(exported: ExportedMetrics) {
  return exported.flatMap(scopedMetricsOf);
}

function lastValueOf(
  reported: ReturnType<typeof reportedMetricsOf>,
  name: string
) {
  return reported.find((m) => m.descriptor.name === name)?.dataPoints.at(-1)
    ?.value;
}

async function startedCheckout(w: DiscoveryWorld): Promise<void> {
  await w.openAccount('acct-ada');
  await w.linkCustomer('acct-ada', 'cus_ada');
  await w.inTransaction((tx) =>
    recordPendingCheckout(
      tx,
      {
        provider: 'stub',
        accountId: 'acct-ada',
        customerId: 'cus_ada',
        startedAtMs: DISCOVERY_NOW_MS,
      },
      { stage: 'grace', nowMs: DISCOVERY_NOW_MS }
    )
  );
}

function pay(w: DiscoveryWorld): void {
  w.provider.put({
    id: 'sub_ada',
    customerId: 'cus_ada',
    accountId: null,
    status: 'trialing',
    periodEndMs: DISCOVERY_NOW_MS + 7 * DAY_MS,
  });
}

describe('a checkout whose confirmation never arrived', () => {
  test('is settled from the provider once its grace period passes', async () => {
    // regression: billing-interrupted-checkout-never-settled
    const w = await openDiscoveryWorld();
    try {
      await startedCheckout(w);
      pay(w);
      w.time.now = DISCOVERY_NOW_MS + CHECKOUT_SETTLEMENT_GRACE_MS - 1;
      await w.drain();
      expect(await w.projections()).toEqual([]);

      w.time.now = DISCOVERY_NOW_MS + CHECKOUT_SETTLEMENT_GRACE_MS;
      await w.drain();
      expect(await w.projections()).toEqual([
        {
          account_id: 'acct-ada',
          provider_subscription_id: 'sub_ada',
          status: 'trialing',
        },
      ]);
      expect(w.notified).toEqual(['acct-ada']);
    } finally {
      await w.db.disconnect();
    }
  });

  test('is looked at again once the checkout can no longer be paid', async () => {
    const w = await openDiscoveryWorld();
    try {
      await startedCheckout(w);
      w.time.now = DISCOVERY_NOW_MS + CHECKOUT_SETTLEMENT_GRACE_MS;
      await w.drain();
      pay(w);
      w.time.now = DISCOVERY_NOW_MS + 10 * HOUR_MS;
      await w.drain();
      expect(await w.projections()).toEqual([]);
      w.time.now = DISCOVERY_NOW_MS + CHECKOUT_OPEN_MS;
      await w.drain();
      expect((await w.projections()).map((row) => row.status)).toEqual([
        'trialing',
      ]);
    } finally {
      await w.db.disconnect();
    }
  });
});

describe('billing reconciliation health', () => {
  afterEach(() => {
    metrics.disable();
    trace.disable();
    propagation.disable();
    context.disable();
  });

  test('reports the unsettled backlog, its age, scan freshness and how long the provider has been down', async () => {
    // regression: billing-reconciliation-backlog-invisible
    const exporter = new InMemoryMetricExporter(
      AggregationTemporality.CUMULATIVE
    );
    const runtime = createWorkerTelemetry({
      serviceName: 'billing-reconciliation-test',
      serviceVersion: '1',
      environment: 'staging',
      buildSha: 'abc',
      exporter: new InMemorySpanExporter(),
      metricExporter: exporter,
    });
    const w = await openDiscoveryWorld();
    try {
      await startedCheckout(w);
      pay(w);
      w.provider.down = true;
      w.time.now = DISCOVERY_NOW_MS + CHECKOUT_SETTLEMENT_GRACE_MS;
      await w.tick();
      w.time.now += 10 * MINUTE_MS;
      await w.tick();
      expect(await w.projections()).toEqual([]);

      await runtime.forceFlush();
      const reported = reportedMetricsOf(exporter.getMetrics());
      const last = (name: string) => lastValueOf(reported, name);
      expect(last(RECONCILIATION_BACKLOG_METRIC.name)).toBe(1);
      expect(last(RECONCILIATION_OLDEST_AGE_METRIC.name)).toBe(600);
      expect(last(RECONCILIATION_SCAN_AGE_METRIC.name)).toBe(600);
      expect(last(PROVIDER_UNAVAILABLE_METRIC.name)).toBe(600);
      expect(
        reported
          .find((m) => m.descriptor.name === RECONCILIATION_ROUNDS_METRIC.name)
          ?.dataPoints.map((p) => [p.attributes['app.outcome'], p.value])
      ).toEqual([['provider_unavailable', 2]]);

      w.provider.down = false;
      w.time.now += HOUR_MS;
      await w.tick();
      expect((await w.projections()).map((row) => row.account_id)).toEqual([
        'acct-ada',
      ]);
    } finally {
      await w.db.disconnect();
      await runtime.shutdown();
    }
  });
});
