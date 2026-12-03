import {
  RECONCILIATION_OLDEST_AGE_METRIC,
  RECONCILIATION_ROUNDS_METRIC,
  RECONCILIATION_SCAN_AGE_METRIC,
} from '@pkgs/observability-root-shared-ts/billing-metrics';
import { OUTBOX_READY_AGE_METRIC } from '@pkgs/observability-root-shared-ts/outbox-metrics';
import type {
  CounterRatioIndicator,
  SampleUnderIndicator,
} from './slo-indicators';

function ageUnder(input: {
  readonly sli: string;
  readonly owner: string;
  readonly metric: string;
  readonly seconds: number;
}): SampleUnderIndicator {
  return {
    kind: 'sample-under',
    sli: input.sli,
    owner: input.owner,
    evidence: 'schedule',
    minimumEventsPerHour: 6,
    investigate: 'errors',
    sliceBy: null,
    cadence: 'standard',
    metric: input.metric,
    scope: [],
    underSeconds: input.seconds,
  };
}

const RECHECK_ROUNDS: CounterRatioIndicator = {
  kind: 'counter-ratio',
  sli: 'membership-rechecks-finishing',
  evidence: 'schedule',
  owner: 'billing',
  minimumEventsPerHour: 6,
  investigate: 'errors',
  sliceBy: null,
  cadence: 'standard',
  metric: RECONCILIATION_ROUNDS_METRIC.name,
  scope: [
    { dimension: 'app.outcome', op: 'is', values: ['success', 'failure'] },
  ],
  good: [{ dimension: 'app.outcome', op: 'is', values: ['success'] }],
};

export const RECOVERY_INDICATORS: readonly (
  | SampleUnderIndicator
  | CounterRatioIndicator
)[] = [
  ageUnder({
    sli: 'minutes-with-no-membership-change-waiting-over-fifteen-minutes',
    owner: 'billing',
    metric: RECONCILIATION_OLDEST_AGE_METRIC.name,
    seconds: 900,
  }),
  ageUnder({
    sli: 'minutes-within-half-an-hour-of-a-full-recheck',
    owner: 'billing',
    metric: RECONCILIATION_SCAN_AGE_METRIC.name,
    seconds: 1800,
  }),
  RECHECK_ROUNDS,
  ageUnder({
    sli: 'minutes-with-no-queued-work-stuck-over-five-minutes',
    owner: 'runtime',
    metric: OUTBOX_READY_AGE_METRIC.name,
    seconds: 300,
  }),
];
