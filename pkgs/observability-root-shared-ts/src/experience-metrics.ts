/**
 * What people experience on their own devices, and what the server owes them
 * in the background, judged where it happens against the thresholds the
 * live objectives in `specs/` name. Each event is counted once per target of
 * its stage as `good`, `bad` or `unknown`, so the stored series stay a small
 * fixed vocabulary (target × operating system × outcome) however many people use the
 * app, and an objective is the share of good among good and bad.
 *
 * Unknown evidence never counts as good: a measurement the device could not
 * take is `unknown`, and an operation that never finished is `bad` once its
 * longest threshold has passed.
 */

import { createMetric, type MetricContract } from './metric-contract';

export type ExperienceUnit = 'ms' | 'bytes' | 'score' | 'outcome';

type Target<Stage extends string> = {
  readonly id: string;
  readonly stage: Stage;
  /** The largest good value, in `unit`; `0` for a yes-or-no outcome. */
  readonly limit: number;
  readonly unit: ExperienceUnit;
};

/** Device targets. Their ids are the `app.experience.target` vocabulary. */
export const EXPERIENCE_TARGETS = [
  { id: 'cold-launch-fast', stage: 'cold-launch', limit: 1_500, unit: 'ms' },
  { id: 'cold-launch-tail', stage: 'cold-launch', limit: 3_000, unit: 'ms' },
  { id: 'relaunch-fast', stage: 'relaunch', limit: 800, unit: 'ms' },
  { id: 'relaunch-tail', stage: 'relaunch', limit: 1_500, unit: 'ms' },
  { id: 'first-paint-fast', stage: 'first-paint', limit: 1_000, unit: 'ms' },
  {
    id: 'startup-code-size',
    stage: 'startup-code',
    limit: 2_000_000,
    unit: 'bytes',
  },
  { id: 'input-fast', stage: 'input', limit: 50, unit: 'ms' },
  { id: 'input-tail', stage: 'input', limit: 200, unit: 'ms' },
  { id: 'screen-open-fast', stage: 'screen-open', limit: 100, unit: 'ms' },
  { id: 'screen-open-tail', stage: 'screen-open', limit: 300, unit: 'ms' },
  { id: 'screen-return-fast', stage: 'screen-return', limit: 100, unit: 'ms' },
  { id: 'resize-frame', stage: 'resize-frame', limit: 17, unit: 'ms' },
  { id: 'play-frame', stage: 'play-frame', limit: 17, unit: 'ms' },
  { id: 'layout-stable', stage: 'layout-shift', limit: 0.1, unit: 'score' },
  {
    id: 'session-without-crash',
    stage: 'session',
    limit: 0,
    unit: 'outcome',
  },
  {
    id: 'device-request-success',
    stage: 'device-request',
    limit: 0,
    unit: 'outcome',
  },
  {
    id: 'local-database-opens',
    stage: 'local-database',
    limit: 0,
    unit: 'outcome',
  },
  {
    id: 'idle-memory',
    stage: 'idle-memory',
    limit: 150_000_000,
    unit: 'bytes',
  },
  { id: 'idle-quiet', stage: 'idle-busy', limit: 0.01, unit: 'score' },
  {
    id: 'pending-change-delivered',
    stage: 'pending-change',
    limit: 10_000,
    unit: 'ms',
  },
  {
    id: 'reconnect-succeeds',
    stage: 'reconnect-outcome',
    limit: 0,
    unit: 'outcome',
  },
  {
    id: 'matched-game-ready',
    stage: 'matched-game-ready',
    limit: 5_000,
    unit: 'ms',
  },
  {
    id: 'next-puzzle-ready',
    stage: 'next-puzzle',
    limit: 1_000,
    unit: 'ms',
  },
] as const satisfies readonly Target<string>[];

export type ExperienceStage = (typeof EXPERIENCE_TARGETS)[number]['stage'];
export type ExperienceTargetId = (typeof EXPERIENCE_TARGETS)[number]['id'];

/** Server targets. Their ids are the `app.service.target` vocabulary. */
export const SERVICE_TARGETS = [
  {
    id: 'queued-work-starts',
    stage: 'queued-work',
    limit: 60_000,
    unit: 'ms',
  },
  {
    id: 'delivery-not-given-up',
    stage: 'delivery-attempt',
    limit: 0,
    unit: 'outcome',
  },
  {
    id: 'notice-delivered',
    stage: 'notice',
    limit: 60_000,
    unit: 'ms',
  },
  {
    id: 'payment-confirmation-handled',
    stage: 'payment-confirmation',
    limit: 0,
    unit: 'outcome',
  },
  {
    id: 'access-after-payment',
    stage: 'access-after-payment',
    limit: 30_000,
    unit: 'ms',
  },
  {
    id: 'privacy-request-on-time',
    stage: 'privacy-request',
    limit: 0,
    unit: 'outcome',
  },
  {
    id: 'change-kept-exactly',
    stage: 'change-reconciled',
    limit: 0,
    unit: 'outcome',
  },
] as const satisfies readonly Target<string>[];

export type ServiceStage = (typeof SERVICE_TARGETS)[number]['stage'];
export type ServiceTargetId = (typeof SERVICE_TARGETS)[number]['id'];

/** The device's operating system family: phones and tablets by maker, everything else a desktop. */
export const EXPERIENCE_OS_FAMILIES = ['desktop', 'ios', 'android'] as const;
export type ExperienceOsFamily = (typeof EXPERIENCE_OS_FAMILIES)[number];

const OUTCOMES = ['good', 'bad', 'unknown'] as const;
type Outcome = (typeof OUTCOMES)[number];

export const EXPERIENCE_TARGET_DIMENSION = 'app.experience.target';
export const EXPERIENCE_OS_DIMENSION = 'app.platform';
export const SERVICE_TARGET_DIMENSION = 'app.service.target';

export const EXPERIENCE_TARGET_METRIC: MetricContract = {
  name: 'app.experience.target',
  description:
    "What people experience on their own devices, judged against each target's threshold; unknown evidence never counts as good",
  type: 'counter',
  unit: '{event}',
  environmentScoped: true,
  dimensions: {
    [EXPERIENCE_TARGET_DIMENSION]: EXPERIENCE_TARGETS.map((t) => t.id),
    [EXPERIENCE_OS_DIMENSION]: EXPERIENCE_OS_FAMILIES,
    'app.outcome': OUTCOMES,
  },
};

export const SERVICE_TARGET_METRIC: MetricContract = {
  name: 'app.service.target',
  description:
    "What the server owes people in the background, judged against each target's threshold; unknown evidence never counts as good",
  type: 'counter',
  unit: '{event}',
  environmentScoped: true,
  dimensions: {
    [SERVICE_TARGET_DIMENSION]: SERVICE_TARGETS.map((t) => t.id),
    'app.outcome': OUTCOMES,
  },
};

/** How one value of a stage fares against one target. */
export function judge(
  target: { readonly limit: number; readonly unit: ExperienceUnit },
  value: number | boolean | null
): Outcome {
  if (value === null) return 'unknown';
  if (typeof value === 'boolean') return value ? 'good' : 'bad';
  if (!Number.isFinite(value) || value < 0) return 'unknown';
  return value <= target.limit ? 'good' : 'bad';
}

type Record = (
  value: number,
  dimensions: Readonly<globalThis.Record<string, string>>
) => boolean;

export type Timers = {
  readonly setTimeout: (run: () => void, ms: number) => unknown;
  readonly clearTimeout: (handle: unknown) => void;
};

function targetsOf<T extends { readonly stage: string }>(
  all: readonly T[],
  stage: string
): readonly T[] {
  return all.filter((target) => target.stage === stage);
}

/**
 * The device recorder. A telemetry composition root installs it once with
 * the device's operating system family and an injected monotonic clock; until then every
 * call records nothing.
 */
export type ExperienceRecorder = {
  /** Count one finished measurement of a stage (a duration, size or score; `true`/`false` for outcomes; `null` when it could not be measured). */
  readonly record: (
    stage: ExperienceStage,
    value: number | boolean | null
  ) => void;
  /**
   * Start timing a stage now (or `elapsedBeforeStartMs` ago). The returned
   * finish counts it; an unfinished one counts as bad once its longest
   * threshold has passed, exactly once.
   */
  readonly begin: (
    stage: ExperienceStage,
    elapsedBeforeStartMs?: number
  ) => (success: boolean) => void;
  readonly dispose: () => void;
};

function createTimedRecorder<Stage extends string>(args: {
  readonly targets: readonly Target<string>[];
  readonly count: (target: Target<string>, outcome: Outcome) => void;
  readonly now: () => number;
  readonly timers?: Timers;
}) {
  const pending = new Set<(success: boolean) => void>();
  let closed = false;
  const record = (stage: Stage, value: number | boolean | null) => {
    if (closed) return;
    for (const target of targetsOf(args.targets, stage))
      args.count(target, judge(target, value));
  };
  const begin = (stage: Stage, elapsedBeforeStartMs = 0) => {
    if (closed) return () => undefined;
    const start = args.now() - Math.max(0, elapsedBeforeStartMs);
    const deadline = Math.max(
      0,
      ...targetsOf(args.targets, stage).map((target) => target.limit)
    );
    let settled = false;
    let timer: unknown;
    const finish = (success: boolean) => {
      if (settled) return;
      settled = true;
      pending.delete(finish);
      if (timer !== undefined) args.timers?.clearTimeout(timer);
      if (success) record(stage, args.now() - start);
      else if (!closed)
        for (const target of targetsOf(args.targets, stage))
          args.count(target, 'bad');
    };
    if (args.timers !== undefined && deadline > 0)
      timer = args.timers.setTimeout(
        () => finish(false),
        Math.max(0, deadline - (args.now() - start)) + 1
      );
    pending.add(finish);
    return finish;
  };
  return {
    record,
    begin,
    dispose: () => {
      for (const finish of [...pending]) finish(false);
      closed = true;
    },
  };
}

let experience: ExperienceRecorder | undefined;

export function createExperienceRecorder(args: {
  readonly os: ExperienceOsFamily;
  readonly now: () => number;
  readonly timers?: Timers;
  readonly metric?: Record;
}): ExperienceRecorder {
  const metric = args.metric ?? createMetric(EXPERIENCE_TARGET_METRIC);
  return createTimedRecorder<ExperienceStage>({
    targets: EXPERIENCE_TARGETS,
    now: args.now,
    ...(args.timers === undefined ? {} : { timers: args.timers }),
    count: (target, outcome) =>
      metric(1, {
        [EXPERIENCE_TARGET_DIMENSION]: target.id,
        [EXPERIENCE_OS_DIMENSION]: args.os,
        'app.outcome': outcome,
      }),
  });
}

/** Install the device recorder; the returned release uninstalls it. */
export function installExperience(recorder: ExperienceRecorder): () => void {
  experience = recorder;
  return () => {
    if (experience === recorder) experience = undefined;
    recorder.dispose();
  };
}

export function recordExperience(
  stage: ExperienceStage,
  value: number | boolean | null
): void {
  experience?.record(stage, value);
}

export function beginExperience(
  stage: ExperienceStage,
  elapsedBeforeStartMs = 0
): (success: boolean) => void {
  return experience?.begin(stage, elapsedBeforeStartMs) ?? (() => undefined);
}

export function experienceEnabled(): boolean {
  return experience !== undefined;
}

export type ServiceRecorder = {
  readonly record: (
    stage: ServiceStage,
    value: number | boolean | null
  ) => void;
};

/** The server recorder: one per request or scheduled run, never global. */
export function createServiceRecorder(
  metric: Record = createMetric(SERVICE_TARGET_METRIC)
): ServiceRecorder {
  return {
    record: (stage, value) => {
      for (const target of targetsOf(SERVICE_TARGETS, stage))
        metric(1, {
          [SERVICE_TARGET_DIMENSION]: target.id,
          'app.outcome': judge(target, value),
        });
    },
  };
}
