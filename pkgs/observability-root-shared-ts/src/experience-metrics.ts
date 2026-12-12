import { createMetric, type MetricContract } from './metric-contract';

export type ExperienceUnit = 'ms' | 'bytes' | 'score' | 'outcome';

type Target<Stage extends string> = {
  readonly id: string;
  readonly stage: Stage;
  readonly limit: number;
  readonly unit: ExperienceUnit;
};

export const EXPERIENCE_TARGETS = [
  { id: 'cold-launch-fast', stage: 'cold-launch', limit: 1_000, unit: 'ms' },
  { id: 'cold-launch-tail', stage: 'cold-launch', limit: 2_000, unit: 'ms' },
  { id: 'relaunch-fast', stage: 'relaunch', limit: 500, unit: 'ms' },
  { id: 'relaunch-tail', stage: 'relaunch', limit: 1_000, unit: 'ms' },
  { id: 'first-paint-fast', stage: 'first-paint', limit: 750, unit: 'ms' },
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
  { id: 'layout-stable', stage: 'layout-shift', limit: 0, unit: 'score' },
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
    id: 'minute-without-freeze',
    stage: 'on-screen-minute',
    limit: 99,
    unit: 'ms',
  },
  {
    id: 'minute-without-lag',
    stage: 'on-screen-minute',
    limit: 49,
    unit: 'ms',
  },
  {
    id: 'pending-change-delivered',
    stage: 'pending-change',
    limit: 5_000,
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
    limit: 2_500,
    unit: 'ms',
  },
  {
    id: 'next-puzzle-ready',
    stage: 'next-puzzle',
    limit: 500,
    unit: 'ms',
  },
] as const satisfies readonly Target<string>[];

export type ExperienceStage = (typeof EXPERIENCE_TARGETS)[number]['stage'];
export type ExperienceTargetId = (typeof EXPERIENCE_TARGETS)[number]['id'];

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
  {
    id: 'membership-reflected',
    stage: 'membership-reconciled',
    limit: 900_000,
    unit: 'ms',
  },
] as const satisfies readonly Target<string>[];

export type ServiceStage = (typeof SERVICE_TARGETS)[number]['stage'];
export type ServiceTargetId = (typeof SERVICE_TARGETS)[number]['id'];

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

export type ExperienceRecorder = {
  readonly record: (
    stage: ExperienceStage,
    value: number | boolean | null
  ) => void;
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
  const pending = new Map<object, () => void>();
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
    const token = {};
    let settled = false;
    let timer: unknown;
    const finish = (success: boolean) => {
      if (settled) return;
      settled = true;
      pending.delete(token);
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
    pending.set(token, () => finish(false));
    return finish;
  };
  return {
    record,
    begin,
    dispose: () => {
      for (const failOpen of [...pending.values()]) failOpen();
      closed = true;
    },
  };
}

const installedExperience: { recorder: ExperienceRecorder | undefined } = {
  recorder: undefined,
};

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

export function installExperience(recorder: ExperienceRecorder): () => void {
  installedExperience.recorder = recorder;
  return () => {
    if (installedExperience.recorder === recorder)
      installedExperience.recorder = undefined;
    recorder.dispose();
  };
}

export function recordExperience(
  stage: ExperienceStage,
  value: number | boolean | null
): void {
  installedExperience.recorder?.record(stage, value);
}

export function beginExperience(
  stage: ExperienceStage,
  elapsedBeforeStartMs = 0
): (success: boolean) => void {
  return (
    installedExperience.recorder?.begin(stage, elapsedBeforeStartMs) ??
    (() => undefined)
  );
}

export function experienceEnabled(): boolean {
  return installedExperience.recorder !== undefined;
}

export type ServiceRecorder = {
  readonly record: (
    stage: ServiceStage,
    value: number | boolean | null
  ) => void;
};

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
