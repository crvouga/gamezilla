import type { MetricContract } from '@pkgs/observability-root-shared-ts/metric-contract';
import { createMetric } from '@pkgs/observability-root-shared-ts/metric-contract';

export const BILLING_RECONCILIATION_BACKLOG_METRIC: MetricContract = {
  name: 'billing.reconciliation.backlog',
  description:
    'Billing reconciliation obligations past due and not yet settled: unsettled checkouts and membership re-checks',
  type: 'gauge',
  unit: '{obligation}',
  dimensions: {},
  environmentScoped: true,
};

export const BILLING_RECONCILIATION_OLDEST_AGE_METRIC: MetricContract = {
  name: 'billing.reconciliation.oldest.age',
  description:
    'Seconds since the oldest unsettled billing reconciliation obligation fell due; 0 when none is waiting',
  type: 'gauge',
  unit: 's',
  dimensions: {},
  environmentScoped: true,
};

export const BILLING_RECONCILIATION_SCAN_AGE_METRIC: MetricContract = {
  name: 'billing.reconciliation.scan.age',
  description:
    'Seconds since the stalest payment provider last finished a full membership discovery scan',
  type: 'gauge',
  unit: 's',
  dimensions: {},
  environmentScoped: true,
};

export const BILLING_RECONCILIATION_PROVIDER_UNAVAILABLE_METRIC: MetricContract =
  {
    name: 'billing.reconciliation.provider.unavailable',
    description:
      'Billing reconciliation reads a payment provider failed or refused; each one backs off and retries',
    type: 'counter',
    unit: '{read}',
    dimensions: {},
    environmentScoped: true,
  };

export const BILLING_RECONCILIATION_DISCOVERED_METRIC: MetricContract = {
  name: 'billing.reconciliation.discovered',
  description:
    'Memberships reconciliation found at a payment provider that the app had not recorded or had recorded stale',
  type: 'counter',
  unit: '{membership}',
  dimensions: {},
  environmentScoped: true,
};

export const BILLING_RECONCILIATION_METRICS: readonly MetricContract[] = [
  BILLING_RECONCILIATION_BACKLOG_METRIC,
  BILLING_RECONCILIATION_OLDEST_AGE_METRIC,
  BILLING_RECONCILIATION_SCAN_AGE_METRIC,
  BILLING_RECONCILIATION_PROVIDER_UNAVAILABLE_METRIC,
  BILLING_RECONCILIATION_DISCOVERED_METRIC,
];

export type ReconciliationHealth = {
  readonly backlog: number;
  readonly oldestAgeS: number;
  readonly scanAgeS: number;
};

export function recordReconciliationHealth(health: ReconciliationHealth): void {
  createMetric(BILLING_RECONCILIATION_BACKLOG_METRIC)(health.backlog, {});
  createMetric(BILLING_RECONCILIATION_OLDEST_AGE_METRIC)(health.oldestAgeS, {});
  createMetric(BILLING_RECONCILIATION_SCAN_AGE_METRIC)(health.scanAgeS, {});
}

export function countProviderUnavailable(): void {
  createMetric(BILLING_RECONCILIATION_PROVIDER_UNAVAILABLE_METRIC)(1, {});
}

export function countDiscovered(memberships: number): void {
  if (memberships > 0)
    createMetric(BILLING_RECONCILIATION_DISCOVERED_METRIC)(memberships, {});
}
