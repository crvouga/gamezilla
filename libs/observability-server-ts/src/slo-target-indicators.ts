import {
  EXPERIENCE_OS_DIMENSION,
  EXPERIENCE_TARGET_DIMENSION,
  EXPERIENCE_TARGET_METRIC,
  type ExperienceTargetId,
  SERVICE_TARGET_DIMENSION,
  SERVICE_TARGET_METRIC,
  type ServiceTargetId,
} from '@pkgs/observability-root-shared-ts/experience-metrics';
import {
  type SYNC_PERFORMANCE_TARGETS,
  SYNC_TARGET_METRIC,
  type SyncCohort,
} from '@pkgs/observability-root-shared-ts/metric-contract';
import type {
  CounterRatioIndicator,
  FailureCount,
  Matcher,
} from './slo-indicators';

const GOOD_OUTCOME: readonly Matcher[] = [
  { dimension: 'app.outcome', op: 'is', values: ['good'] },
];

const BAD_OUTCOME_COUNTS: FailureCount = { window: '15m', push: 3, page: 6 };

function judgedTarget(input: {
  readonly sli: string;
  readonly owner: string;
  readonly metric: string;
  readonly scope: readonly Matcher[];
  readonly sliceBy: string | null;
  readonly minimumEventsPerHour: number;
}): CounterRatioIndicator {
  return {
    kind: 'counter-ratio',
    sli: input.sli,
    owner: input.owner,
    evidence: 'people',
    minimumEventsPerHour: input.minimumEventsPerHour,
    investigate: 'slow',
    sliceBy: input.sliceBy,
    cadence: 'standard',
    failureCounts: BAD_OUTCOME_COUNTS,
    metric: input.metric,
    scope: input.scope,
    good: GOOD_OUTCOME,
  };
}

function deviceTarget(input: {
  readonly sli: string;
  readonly target: ExperienceTargetId;
  readonly owner: string;
}): CounterRatioIndicator {
  return judgedTarget({
    sli: input.sli,
    owner: input.owner,
    metric: EXPERIENCE_TARGET_METRIC.name,
    scope: [
      {
        dimension: EXPERIENCE_TARGET_DIMENSION,
        op: 'is',
        values: [input.target],
      },
    ],
    sliceBy: EXPERIENCE_OS_DIMENSION,
    minimumEventsPerHour: 30,
  });
}

function serviceTarget(input: {
  readonly sli: string;
  readonly target: ServiceTargetId;
  readonly owner: string;
}): CounterRatioIndicator {
  return judgedTarget({
    sli: input.sli,
    owner: input.owner,
    metric: SERVICE_TARGET_METRIC.name,
    scope: [
      { dimension: SERVICE_TARGET_DIMENSION, op: 'is', values: [input.target] },
    ],
    sliceBy: null,
    minimumEventsPerHour: 5,
  });
}

function syncTarget(input: {
  readonly sli: string;
  readonly target: (typeof SYNC_PERFORMANCE_TARGETS)[number]['id'];
  readonly cohort: Extract<SyncCohort, 'foreground' | 'server'>;
}): CounterRatioIndicator {
  return judgedTarget({
    sli: input.sli,
    owner: 'runtime',
    metric: SYNC_TARGET_METRIC.name,
    scope: [
      { dimension: 'app.sync.target', op: 'is', values: [input.target] },
      { dimension: 'app.sync.cohort', op: 'is', values: [input.cohort] },
    ],
    sliceBy: null,
    minimumEventsPerHour: input.cohort === 'server' ? 30 : 10,
  });
}

export const JUDGED_TARGET_INDICATORS: readonly CounterRatioIndicator[] = [
  deviceTarget({
    sli: 'cold-launches-usable-within-a-second',
    target: 'cold-launch-fast',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'cold-launches-usable-within-two-seconds',
    target: 'cold-launch-tail',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'relaunches-usable-within-half-a-second',
    target: 'relaunch-fast',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'relaunches-usable-within-a-second',
    target: 'relaunch-tail',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'first-paint-within-three-quarters-of-a-second',
    target: 'first-paint-fast',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'startups-within-the-code-budget',
    target: 'startup-code-size',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'taps-and-keys-shown-within-fifty-milliseconds',
    target: 'input-fast',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'taps-and-keys-shown-within-a-fifth-of-a-second',
    target: 'input-tail',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'screens-open-within-a-tenth-of-a-second',
    target: 'screen-open-fast',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'screens-open-within-three-tenths-of-a-second',
    target: 'screen-open-tail',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'screens-returned-to-within-a-tenth-of-a-second',
    target: 'screen-return-fast',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'resizing-keeps-up',
    target: 'resize-frame',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'minutes-on-screen-without-a-freeze',
    target: 'minute-without-freeze',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'minutes-on-screen-without-lag',
    target: 'minute-without-lag',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'screens-that-stay-still',
    target: 'layout-stable',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'visits-without-a-crash',
    target: 'session-without-crash',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'requests-that-reach-the-app',
    target: 'device-request-success',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'device-storage-opens',
    target: 'local-database-opens',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'idle-memory-within-budget',
    target: 'idle-memory',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'idle-spells-that-stay-quiet',
    target: 'idle-quiet',
    owner: 'runtime',
  }),
  syncTarget({
    sli: 'own-changes-shown-within-twenty-five-milliseconds',
    target: 'local-write-fast',
    cohort: 'foreground',
  }),
  syncTarget({
    sli: 'own-changes-shown-within-fifty-milliseconds',
    target: 'local-write-tail',
    cohort: 'foreground',
  }),
  syncTarget({
    sli: 'loads-within-a-hundred-and-fifty-milliseconds',
    target: 'read-fast',
    cohort: 'foreground',
  }),
  syncTarget({
    sli: 'loads-within-two-fifths-of-a-second',
    target: 'read-tail',
    cohort: 'foreground',
  }),
  syncTarget({
    sli: 'loads-within-a-second',
    target: 'read-deadline',
    cohort: 'foreground',
  }),
  syncTarget({
    sli: 'saves-confirmed-within-a-hundred-and-fifty-milliseconds',
    target: 'write-fast',
    cohort: 'foreground',
  }),
  syncTarget({
    sli: 'saves-confirmed-within-two-fifths-of-a-second',
    target: 'write-tail',
    cohort: 'foreground',
  }),
  syncTarget({
    sli: 'saves-confirmed-within-a-second',
    target: 'write-deadline',
    cohort: 'foreground',
  }),
  syncTarget({
    sli: 'others-changes-shown-within-a-hundred-and-fifty-milliseconds',
    target: 'peer-fast',
    cohort: 'foreground',
  }),
  syncTarget({
    sli: 'others-changes-shown-within-half-a-second',
    target: 'peer-tail',
    cohort: 'foreground',
  }),
  syncTarget({
    sli: 'reconnects-within-a-second',
    target: 'reconnect-fast',
    cohort: 'foreground',
  }),
  syncTarget({
    sli: 'reconnects-within-two-and-a-half-seconds',
    target: 'reconnect-tail',
    cohort: 'foreground',
  }),
  syncTarget({
    sli: 'stored-answers-within-fifteen-milliseconds',
    target: 'database-fast',
    cohort: 'server',
  }),
  syncTarget({
    sli: 'stored-answers-within-fifty-milliseconds',
    target: 'database-tail',
    cohort: 'server',
  }),
  syncTarget({
    sli: 'changes-sent-on-within-a-hundred-and-fifty-milliseconds',
    target: 'delivery-fast',
    cohort: 'server',
  }),
  syncTarget({
    sli: 'changes-sent-on-within-half-a-second',
    target: 'delivery-tail',
    cohort: 'server',
  }),
  deviceTarget({
    sli: 'reconnections-that-succeed',
    target: 'reconnect-succeeds',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'waiting-changes-sent-within-five-seconds',
    target: 'pending-change-delivered',
    owner: 'runtime',
  }),
  serviceTarget({
    sli: 'changes-kept-exactly',
    target: 'change-kept-exactly',
    owner: 'runtime',
  }),
  deviceTarget({
    sli: 'play-refreshes-on-time',
    target: 'play-frame',
    owner: 'games',
  }),
  deviceTarget({
    sli: 'matched-games-ready-within-two-and-a-half-seconds',
    target: 'matched-game-ready',
    owner: 'games',
  }),
  deviceTarget({
    sli: 'next-puzzles-ready-within-half-a-second',
    target: 'next-puzzle-ready',
    owner: 'games',
  }),
  serviceTarget({
    sli: 'queued-work-started-within-a-minute',
    target: 'queued-work-starts',
    owner: 'runtime',
  }),
  serviceTarget({
    sli: 'deliveries-not-given-up',
    target: 'delivery-not-given-up',
    owner: 'runtime',
  }),
  serviceTarget({
    sli: 'notices-delivered-within-a-minute',
    target: 'notice-delivered',
    owner: 'runtime',
  }),
  serviceTarget({
    sli: 'payment-confirmations-handled',
    target: 'payment-confirmation-handled',
    owner: 'billing',
  }),
  serviceTarget({
    sli: 'access-within-thirty-seconds-of-paying',
    target: 'access-after-payment',
    owner: 'billing',
  }),
  serviceTarget({
    sli: 'membership-changes-shown-within-fifteen-minutes',
    target: 'membership-reflected',
    owner: 'billing',
  }),
  serviceTarget({
    sli: 'privacy-requests-done-on-time',
    target: 'privacy-request-on-time',
    owner: 'profile',
  }),
];
