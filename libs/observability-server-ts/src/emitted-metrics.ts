import { ROUTE_GROUPS } from '@libs/observability-shared-ts/route-groups';
import {
  BUG_REPORT_SEND_DURATION_METRIC,
  BUG_REPORT_SENDS_METRIC,
} from '@pkgs/feedback-server-ts/send-metrics';
import {
  BILLING_CALLBACKS_METRIC,
  PROVIDER_UNAVAILABLE_METRIC,
  RECONCILIATION_BACKLOG_METRIC,
  RECONCILIATION_OLDEST_AGE_METRIC,
  RECONCILIATION_ROUNDS_METRIC,
  RECONCILIATION_SCAN_AGE_METRIC,
  WEBHOOK_TIMELINESS_METRIC,
} from '@pkgs/observability-root-shared-ts/billing-metrics';
import {
  EXPERIENCE_TARGET_METRIC,
  SERVICE_TARGET_METRIC,
} from '@pkgs/observability-root-shared-ts/experience-metrics';
import { httpMetricContracts } from '@pkgs/observability-root-shared-ts/http-metrics';
import type { MetricContract } from '@pkgs/observability-root-shared-ts/metric-contract';
import { SYNC_TARGET_METRIC } from '@pkgs/observability-root-shared-ts/metric-contract';
import { MUTATION_REPLAYS_METRIC } from '@pkgs/observability-root-shared-ts/mutation-metrics';
import {
  OUTBOX_DELIVERIES_EXHAUSTED_METRIC,
  OUTBOX_DRAIN_RUNS_METRIC,
  OUTBOX_READY_AGE_METRIC,
} from '@pkgs/observability-root-shared-ts/outbox-metrics';
import {
  EXPORT_ATTEMPTS_METRIC,
  pipelineHeartbeatContract,
  SCHEMA_VIOLATIONS_METRIC,
} from '@pkgs/observability-root-shared-ts/pipeline-metrics';
import type { PrometheusSeries } from '@pkgs/observability-root-shared-ts/prometheus-names';
import {
  escapePrometheusName,
  prometheusSeries,
} from '@pkgs/observability-root-shared-ts/prometheus-names';
import { CI_WORKFLOW_METRIC } from './ci-workflow-results';
import { SYNTHETIC_CHECK_METRIC } from './synthetic-checks';
import {
  PROBE_CERT_EXPIRY_METRIC,
  PROBE_DURATION_METRIC,
  PROBE_SUCCESS_METRIC,
} from './synthetic-monitoring';

export type EnvironmentPlacement =
  | { readonly kind: 'label'; readonly label: string }
  | { readonly kind: 'job-suffix' };

const ON_THE_POINT: EnvironmentPlacement = {
  kind: 'label',
  label: 'deployment_environment_name',
};
const IN_THE_JOB: EnvironmentPlacement = { kind: 'job-suffix' };

export type EmittedMetric = {
  readonly contract: MetricContract;
  readonly series: PrometheusSeries;
  readonly openDimensions: readonly string[];
  readonly environment: EnvironmentPlacement;
};

const http = httpMetricContracts(ROUTE_GROUPS);
const heartbeat = pipelineHeartbeatContract('');

function emitted(
  contract: MetricContract,
  openDimensions: readonly string[] = [],
  environment: EnvironmentPlacement = ON_THE_POINT
): EmittedMetric {
  return {
    contract,
    series: prometheusSeries(contract),
    openDimensions,
    environment,
  };
}

export const EMITTED_METRICS: readonly EmittedMetric[] = [
  emitted(SYNC_TARGET_METRIC),
  emitted(EXPERIENCE_TARGET_METRIC),
  emitted(SERVICE_TARGET_METRIC),
  emitted(http.requests),
  emitted(http.duration),
  emitted(MUTATION_REPLAYS_METRIC),
  emitted(heartbeat, Object.keys(heartbeat.dimensions)),
  emitted(EXPORT_ATTEMPTS_METRIC),
  emitted(SCHEMA_VIOLATIONS_METRIC),
  emitted(OUTBOX_DELIVERIES_EXHAUSTED_METRIC),
  emitted(OUTBOX_DRAIN_RUNS_METRIC),
  emitted(OUTBOX_READY_AGE_METRIC),
  emitted(BILLING_CALLBACKS_METRIC),
  emitted(RECONCILIATION_BACKLOG_METRIC),
  emitted(RECONCILIATION_OLDEST_AGE_METRIC),
  emitted(RECONCILIATION_SCAN_AGE_METRIC),
  emitted(RECONCILIATION_ROUNDS_METRIC),
  emitted(PROVIDER_UNAVAILABLE_METRIC),
  emitted(WEBHOOK_TIMELINESS_METRIC),
  emitted(BUG_REPORT_SENDS_METRIC),
  emitted(BUG_REPORT_SEND_DURATION_METRIC),
  emitted(SYNTHETIC_CHECK_METRIC),
  emitted(CI_WORKFLOW_METRIC),
  emitted(PROBE_SUCCESS_METRIC, ['job'], IN_THE_JOB),
  emitted(PROBE_DURATION_METRIC, ['job'], IN_THE_JOB),
  emitted(PROBE_CERT_EXPIRY_METRIC, ['job'], IN_THE_JOB),
];

export function emittedMetric(name: string): EmittedMetric {
  const found = EMITTED_METRICS.find((m) => m.contract.name === name);
  if (found === undefined) {
    throw new Error(
      `observability: no emitted metric named ${name} (${EMITTED_METRICS.map((m) => m.contract.name).join(', ')})`
    );
  }
  return found;
}

export function emittedSeriesNames(): ReadonlySet<string> {
  return new Set(EMITTED_METRICS.flatMap((m) => seriesNamesOf(m)));
}

export function seriesNamesOf(metric: EmittedMetric): readonly string[] {
  const { series } = metric;
  if (series.kind === 'counter') return [series.total];
  if (series.kind === 'gauge') return [series.value];
  return [series.bucket, series.sum, series.count];
}

export function labelOf(dimension: string): string {
  return escapePrometheusName(dimension);
}

export const IDENTITY_LABELS: readonly string[] = ['le', 'job', 'instance'];

export function labelsOf(metric: EmittedMetric): ReadonlySet<string> {
  return new Set([
    ...Object.keys(metric.contract.dimensions).map(labelOf),
    ...(metric.environment.kind === 'label' ? [metric.environment.label] : []),
    ...IDENTITY_LABELS,
  ]);
}
