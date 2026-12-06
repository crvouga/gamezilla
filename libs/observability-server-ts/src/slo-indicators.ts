import {
  INTERACTIVE_ROUTE_GROUPS,
  PEOPLE_ROUTE_GROUPS,
} from '@libs/observability-shared-ts/route-groups';
import {
  BUG_REPORT_SEND_DURATION_METRIC,
  BUG_REPORT_SENDS_METRIC,
} from '@pkgs/feedback-server-ts/send-metrics';
import {
  HTTP_DURATION_METRIC,
  HTTP_REQUESTS_METRIC,
} from '@pkgs/observability-root-shared-ts/http-metrics';
import { MUTATION_REPLAYS_METRIC } from '@pkgs/observability-root-shared-ts/mutation-metrics';
import { OUTBOX_DRAIN_RUNS_METRIC } from '@pkgs/observability-root-shared-ts/outbox-metrics';
import { RECOVERY_INDICATORS } from './slo-recovery-indicators';
import { JUDGED_TARGET_INDICATORS } from './slo-target-indicators';
import type { RecordedCheck } from './synthetic-checks';
import {
  RESTORE_DRILL_CHECK,
  SYNTHETIC_CHECK_DIMENSION,
  SYNTHETIC_CHECK_METRIC,
} from './synthetic-checks';
import type { ProbeCheck } from './synthetic-monitoring';
import {
  PROBE_DURATION_METRIC,
  PROBE_SUCCESS_METRIC,
} from './synthetic-monitoring';

export type Matcher = {
  readonly dimension: string;
  readonly op: 'is' | 'is-not';
  readonly values: readonly string[];
};

export type FailureCount = {
  readonly window: string;
  readonly push: number;
  readonly page: number;
};

type Described = {
  readonly sli: string;
  readonly owner: string;
  readonly minimumEventsPerHour: number;
  readonly investigate: 'errors' | 'slow';
  readonly sliceBy: string | null;
  readonly cadence: 'standard' | 'ten-minutely' | 'sparse';
  readonly fastBurnHold?: string;
  readonly failureCounts?: FailureCount;
  readonly evidence: 'people' | 'schedule';
};

export type CounterRatioIndicator = Described & {
  readonly kind: 'counter-ratio';
  readonly metric: string;
  readonly scope: readonly Matcher[];
  readonly good: readonly Matcher[];
};

export type HistogramUnderIndicator = Described & {
  readonly kind: 'histogram-under';
  readonly metric: string;
  readonly scope: readonly Matcher[];
  readonly underSeconds: number;
};

export type SampleShareIndicator = Described & {
  readonly kind: 'sample-share';
  readonly metric: string;
  readonly scope: readonly Matcher[];
};

export type SampleUnderIndicator = Described & {
  readonly kind: 'sample-under';
  readonly metric: string;
  readonly scope: readonly Matcher[];
  readonly underSeconds: number;
};

export type MetricIndicator =
  | CounterRatioIndicator
  | HistogramUnderIndicator
  | SampleShareIndicator
  | SampleUnderIndicator;

export function isSampled(
  indicator: MetricIndicator
): indicator is SampleShareIndicator | SampleUnderIndicator {
  return indicator.kind === 'sample-share' || indicator.kind === 'sample-under';
}
export type Indicator = MetricIndicator;

const ROUTE_GROUP = 'app.http.route_group';

const routeGroups = (values: readonly string[]): readonly Matcher[] => [
  { dimension: ROUTE_GROUP, op: 'is', values },
];

const peopleRequests = routeGroups(PEOPLE_ROUTE_GROUPS);

function healthChecks(input: {
  readonly sli: string;
  readonly owner: string;
  readonly checks: readonly RecordedCheck[];
}): SampleShareIndicator {
  return {
    kind: 'sample-share',
    sli: input.sli,
    owner: input.owner,
    evidence: 'schedule',
    minimumEventsPerHour: 0.03,
    investigate: 'errors',
    sliceBy: SYNTHETIC_CHECK_DIMENSION,
    cadence: 'sparse',
    failureCounts: { window: '1h', push: 1, page: 1 },
    metric: SYNTHETIC_CHECK_METRIC.name,
    scope: [
      { dimension: SYNTHETIC_CHECK_DIMENSION, op: 'is', values: input.checks },
    ],
  };
}

const SLOW_REQUEST_COUNTS: FailureCount = { window: '15m', push: 3, page: 6 };

function under(input: {
  readonly sli: string;
  readonly groups: readonly string[];
  readonly seconds: number;
  readonly failureCounts?: FailureCount;
}): HistogramUnderIndicator {
  return {
    ...(input.failureCounts === undefined
      ? {}
      : { failureCounts: input.failureCounts }),
    kind: 'histogram-under',
    sli: input.sli,
    owner: 'runtime',
    evidence: 'people',
    minimumEventsPerHour: 60,
    investigate: 'slow',
    sliceBy: ROUTE_GROUP,
    cadence: 'standard',
    metric: HTTP_DURATION_METRIC,
    scope: routeGroups(input.groups),
    underSeconds: input.seconds,
  };
}

function bugReportSendsUnder(input: {
  readonly sli: string;
  readonly seconds: number;
  readonly failureCounts?: FailureCount;
}): HistogramUnderIndicator {
  return {
    ...(input.failureCounts === undefined
      ? {}
      : { failureCounts: input.failureCounts }),
    kind: 'histogram-under',
    sli: input.sli,
    owner: 'feedback',
    evidence: 'people',
    minimumEventsPerHour: 1,
    investigate: 'slow',
    sliceBy: null,
    cadence: 'standard',
    metric: BUG_REPORT_SEND_DURATION_METRIC.name,
    scope: [],
    underSeconds: input.seconds,
  };
}

const OPENING: readonly ProbeCheck[] = ['app-shell', 'api-ready'];

const LONE_PROBE_HOLD = '6m';

function probeDuration(input: {
  readonly sli: string;
  readonly seconds: number;
}): SampleUnderIndicator {
  return {
    kind: 'sample-under',
    sli: input.sli,
    owner: 'runtime',
    evidence: 'schedule',
    minimumEventsPerHour: 60,
    investigate: 'slow',
    sliceBy: 'job',
    cadence: 'standard',
    fastBurnHold: LONE_PROBE_HOLD,
    metric: PROBE_DURATION_METRIC.name,
    scope: [{ dimension: 'job', op: 'is', values: OPENING }],
    underSeconds: input.seconds,
  };
}

export const INDICATORS: readonly Indicator[] = [
  ...JUDGED_TARGET_INDICATORS,
  ...RECOVERY_INDICATORS,
  {
    kind: 'counter-ratio',
    sli: 'people-requests-served',
    evidence: 'people',
    owner: 'runtime',
    minimumEventsPerHour: 60,
    investigate: 'errors',
    sliceBy: ROUTE_GROUP,
    cadence: 'standard',
    failureCounts: { window: '5m', push: 1, page: 3 },
    metric: HTTP_REQUESTS_METRIC,
    scope: peopleRequests,
    good: [
      { dimension: 'app.http.status_class', op: 'is-not', values: ['5xx'] },
    ],
  },
  {
    kind: 'counter-ratio',
    sli: 'changes-saved-first-time',
    evidence: 'people',
    owner: 'runtime',
    minimumEventsPerHour: 5,
    investigate: 'errors',
    sliceBy: null,
    cadence: 'standard',
    failureCounts: { window: '5m', push: 1, page: 3 },
    metric: MUTATION_REPLAYS_METRIC.name,
    scope: [],
    good: [
      { dimension: 'app.mutation.outcome', op: 'is-not', values: ['failed'] },
    ],
  },
  under({
    sli: 'saves-and-loads-answered-within-a-quarter-second',
    groups: ['sync'],
    seconds: 0.25,
  }),
  under({
    sli: 'saves-and-loads-answered-within-half-a-second',
    groups: ['sync'],
    seconds: 0.5,
    failureCounts: SLOW_REQUEST_COUNTS,
  }),
  under({
    sli: 'sign-in-requests-answered-within-a-quarter-second',
    groups: ['session'],
    seconds: 0.25,
  }),
  under({
    sli: 'sign-in-requests-answered-within-half-a-second',
    groups: ['session'],
    seconds: 0.5,
    failureCounts: SLOW_REQUEST_COUNTS,
  }),
  under({
    sli: 'people-requests-answered-within-a-second',
    groups: INTERACTIVE_ROUTE_GROUPS,
    seconds: 1,
    failureCounts: SLOW_REQUEST_COUNTS,
  }),
  {
    kind: 'sample-share',
    sli: 'outside-pings-answered',
    evidence: 'schedule',
    owner: 'runtime',
    minimumEventsPerHour: 60,
    investigate: 'errors',
    sliceBy: 'job',
    cadence: 'standard',
    fastBurnHold: LONE_PROBE_HOLD,
    metric: PROBE_SUCCESS_METRIC.name,
    scope: [{ dimension: 'job', op: 'is', values: OPENING }],
  },
  probeDuration({
    sli: 'outside-pings-answered-within-half-a-second',
    seconds: 0.5,
  }),
  probeDuration({
    sli: 'outside-pings-answered-within-a-second',
    seconds: 1,
  }),
  {
    kind: 'sample-share',
    sli: 'broker-pings-answered',
    evidence: 'schedule',
    owner: 'runtime',
    minimumEventsPerHour: 3,
    investigate: 'errors',
    sliceBy: null,
    cadence: 'ten-minutely',
    metric: PROBE_SUCCESS_METRIC.name,
    scope: [{ dimension: 'job', op: 'is', values: ['broker'] }],
  },
  healthChecks({
    sli: 'team-checks-passing',
    owner: 'runtime',
    checks: ['runtime.reaching-the-app', 'runtime.serving-people'],
  }),
  healthChecks({
    sli: 'first-opening-checks-passing',
    owner: 'runtime',
    checks: ['journeys.first-opening'],
  }),
  healthChecks({
    sli: 'reopening-checks-passing',
    owner: 'runtime',
    checks: ['journeys.reopening', 'journeys.every-screen-opening'],
  }),
  healthChecks({
    sli: 'sign-in-checks-passing',
    owner: 'auth',
    checks: ['auth.sign-in'],
  }),
  healthChecks({
    sli: 'space-checks-passing',
    owner: 'spaces',
    checks: ['spaces.spaces'],
  }),
  healthChecks({
    sli: 'live-update-checks-passing',
    owner: 'spaces',
    checks: ['spaces.live-updates'],
  }),
  healthChecks({
    sli: 'game-journeys-passing',
    owner: 'games',
    checks: [
      'battleship.battleship-health',
      'connect-four.connect-four-health',
      'journeys.back-from-quoridor',
      'journeys.battleship-game',
      'journeys.chess-puzzle-history',
      'journeys.connect-four-game',
      'journeys.critical-journeys',
      'journeys.game-session',
      'journeys.hearts-first-trick',
      'journeys.hearts-start',
      'journeys.join-and-offline',
      'journeys.light-cycles-start',
      'journeys.multiplayer-game',
      'journeys.numberlink-packs',
      'journeys.pong-game',
      'journeys.quoridor-game',
      'journeys.recover-game-session',
      'journeys.return-to-quoridor',
      'journeys.sokoban-packs',
      'journeys.word-tiles-start',
      'quoridor.quoridor-health',
    ],
  }),
  healthChecks({
    sli: 'outside-service-checks-passing',
    owner: 'runtime',
    checks: ['runtime.connected-services', 'runtime.stored-files'],
  }),
  healthChecks({
    sli: 'data-copy-checks-passing',
    owner: 'runtime',
    checks: ['runtime.data-copies'],
  }),
  healthChecks({
    sli: 'copies-brought-back',
    owner: 'runtime',
    checks: [RESTORE_DRILL_CHECK],
  }),
  healthChecks({
    sli: 'payment-checks-passing',
    owner: 'billing',
    checks: ['billing.payments'],
  }),
  healthChecks({
    sli: 'bug-report-checks-passing',
    owner: 'feedback',
    checks: ['feedback.receiving-bug-reports'],
  }),
  {
    kind: 'counter-ratio',
    sli: 'bug-reports-taken',
    evidence: 'people',
    owner: 'feedback',
    minimumEventsPerHour: 1,
    investigate: 'errors',
    sliceBy: null,
    cadence: 'standard',
    failureCounts: { window: '1h', push: 1, page: 3 },
    metric: BUG_REPORT_SENDS_METRIC.name,
    scope: [],
    good: [{ dimension: 'app.outcome', op: 'is-not', values: ['failed'] }],
  },
  bugReportSendsUnder({
    sli: 'bug-reports-answered-within-two-and-a-half-seconds',
    seconds: 2.5,
  }),
  bugReportSendsUnder({
    sli: 'bug-reports-answered-within-five-seconds',
    seconds: 5,
    failureCounts: { window: '1h', push: 1, page: 3 },
  }),
  healthChecks({
    sli: 'team-tool-checks-passing',
    owner: 'observability',
    checks: [
      'profile.finding-a-person',
      'runtime.declared-environment',
      'runtime.request-records',
    ],
  }),
  {
    kind: 'counter-ratio',
    sli: 'background-runs-completing',
    evidence: 'schedule',
    owner: 'runtime',
    minimumEventsPerHour: 30,
    investigate: 'errors',
    sliceBy: null,
    cadence: 'standard',
    metric: OUTBOX_DRAIN_RUNS_METRIC.name,
    scope: [],
    good: [{ dimension: 'app.outcome', op: 'is', values: ['success'] }],
  },
];

export function indicatorFor(sli: string): Indicator | undefined {
  return INDICATORS.find((candidate) => candidate.sli === sli);
}

export function metricIndicators(): readonly MetricIndicator[] {
  return INDICATORS;
}
