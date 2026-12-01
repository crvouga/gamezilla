import {
  PROVIDER_UNAVAILABLE_METRIC,
  RECONCILIATION_BACKLOG_METRIC,
  RECONCILIATION_OLDEST_AGE_METRIC,
  RECONCILIATION_ROUNDS_METRIC,
  RECONCILIATION_SCAN_AGE_METRIC,
  type ReconciliationRoundOutcome,
  WEBHOOK_TIMELINESS_METRIC,
  type WebhookTimeliness,
} from '@pkgs/observability-root-shared-ts/billing-metrics';
import { createServiceRecorder } from '@pkgs/observability-root-shared-ts/experience-metrics';
import {
  createMetric,
  type MetricContract,
} from '@pkgs/observability-root-shared-ts/metric-contract';

export type ReconciliationRound = {
  readonly outcome: ReconciliationRoundOutcome;
  readonly backlog: number;
  readonly oldestUnreconciledAgeMs: number;
  readonly lastFullScanAgeMs: number;
  readonly providerUnavailableMs: number;
};

function recordAge(contract: MetricContract, ms: number): void {
  if (Number.isFinite(ms)) createMetric(contract)(Math.max(0, ms) / 1000, {});
}

export function recordReconciliationRound(round: ReconciliationRound): void {
  createMetric(RECONCILIATION_ROUNDS_METRIC)(1, {
    'app.outcome': round.outcome,
  });
  createMetric(RECONCILIATION_BACKLOG_METRIC)(Math.max(0, round.backlog), {});
  recordAge(RECONCILIATION_OLDEST_AGE_METRIC, round.oldestUnreconciledAgeMs);
  recordAge(RECONCILIATION_SCAN_AGE_METRIC, round.lastFullScanAgeMs);
  recordAge(PROVIDER_UNAVAILABLE_METRIC, round.providerUnavailableMs);
}

export function recordMembershipReflected(lagMs: number | null): void {
  createServiceRecorder().record('membership-reconciled', lagMs);
}

export function countWebhookTimeliness(timeliness: WebhookTimeliness): void {
  createMetric(WEBHOOK_TIMELINESS_METRIC)(1, { 'app.outcome': timeliness });
}
