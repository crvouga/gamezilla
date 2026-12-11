import { metrics } from '@opentelemetry/api';
import { ATTR } from './attributes';

export type StateCell<Value> = {
  readonly read: () => Value;
  readonly write: (next: Value) => void;
};

export function stateCell<Value>(initial: Value): StateCell<Value> {
  let current = initial;
  return {
    read: () => current,
    write: (next) => {
      current = next;
    },
  };
}

export const METRIC_DIMENSION_KEYS = [
  ATTR.DEPLOYMENT_ENVIRONMENT_NAME,
  'telemetry.outcome',
  'app.outcome',
  'app.sync.stage',
  'app.sync.cohort',
  'app.sync.target',
  'app.experience.target',
  'app.platform',
  'app.service.target',
  'http.request.method',
  'app.http.status_class',
  'app.http.route_group',
  'app.mutation.outcome',
  'error.type',
  'game.mode',
  'app.room.module',
  'app.room.outcome',
  'web_vital.name',
  'app.synthetic.check',
] as const;

export const HISTOGRAM_BOUNDARIES: readonly number[] = [
  0.1, 0.25, 0.5, 1, 2.5, 5,
];

export const SERIES_BUDGET = 256;

export type MetricContract = {
  readonly name: string;
  readonly description: string;
  readonly unit: string;
  readonly type: 'counter' | 'histogram' | 'gauge';
  readonly dimensions: Readonly<Record<string, readonly string[]>>;
  readonly environmentScoped?: boolean;
};

const DIMENSION_VALUE = /^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,63}$/;
const metricEnvironment = stateCell('local');

export function setMetricEnvironment(environment: string): void {
  metricEnvironment.write(
    DIMENSION_VALUE.test(environment) ? environment : 'unknown'
  );
}

function isApprovedDimensionKey(key: string): boolean {
  return METRIC_DIMENSION_KEYS.some((known) => known === key);
}

export function createMetric(contract: MetricContract) {
  for (const [key, values] of Object.entries(contract.dimensions)) {
    if (
      !isApprovedDimensionKey(key) ||
      values.some((value) => !DIMENSION_VALUE.test(value)) ||
      new Set(values).size !== values.length
    )
      throw new Error(
        'Metric dimensions require an approved finite vocabulary'
      );
  }
  const combinations = Object.values(contract.dimensions).reduce(
    (total, values) => total * values.length,
    1
  );
  if (combinations < 1 || combinations > SERIES_BUDGET)
    throw new Error('Metric dimensions exceed the series budget');
  const meter = metrics.getMeter('@pkgs/observability');
  const instrument =
    contract.type === 'counter'
      ? meter.createCounter(contract.name, contract)
      : contract.type === 'gauge'
        ? meter.createGauge(contract.name, contract)
        : meter.createHistogram(contract.name, contract);
  return (
    value: number,
    attributes: Readonly<Record<string, string>>
  ): boolean => {
    if (
      !Number.isFinite(value) ||
      value < 0 ||
      !validDimensions(contract, attributes)
    )
      return false;
    const stamped =
      contract.environmentScoped === true
        ? {
            ...attributes,
            [ATTR.DEPLOYMENT_ENVIRONMENT_NAME]: metricEnvironment.read(),
          }
        : attributes;
    try {
      if ('add' in instrument) instrument.add(value, stamped);
      else instrument.record(value, stamped);
      return true;
    } catch {
      return false;
    }
  };
}

function validDimensions(
  contract: MetricContract,
  attributes: Readonly<Record<string, string>>
): boolean {
  return (
    Object.keys(attributes).length ===
      Object.keys(contract.dimensions).length &&
    Object.entries(attributes).every(
      ([key, value]) => contract.dimensions[key]?.includes(value) === true
    )
  );
}

export const SYNC_PERFORMANCE_TARGETS = [
  { id: 'local-write-fast', stage: 'local-write', ms: 25, share: 0.95 },
  { id: 'local-write-tail', stage: 'local-write', ms: 50, share: 0.99 },
  { id: 'read-fast', stage: 'read', ms: 150, share: 0.95 },
  { id: 'read-tail', stage: 'read', ms: 400, share: 0.99 },
  { id: 'read-deadline', stage: 'read', ms: 1000, share: 0.999 },
  { id: 'write-fast', stage: 'write', ms: 150, share: 0.95 },
  { id: 'write-tail', stage: 'write', ms: 400, share: 0.99 },
  { id: 'write-deadline', stage: 'write', ms: 1000, share: 0.999 },
  { id: 'peer-fast', stage: 'peer', ms: 150, share: 0.95 },
  { id: 'peer-tail', stage: 'peer', ms: 500, share: 0.99 },
  { id: 'reconnect-fast', stage: 'reconnect', ms: 1000, share: 0.95 },
  { id: 'reconnect-tail', stage: 'reconnect', ms: 2500, share: 0.99 },
  { id: 'database-fast', stage: 'database', ms: 15, share: 0.95 },
  { id: 'database-tail', stage: 'database', ms: 50, share: 0.99 },
  { id: 'delivery-fast', stage: 'delivery', ms: 150, share: 0.95 },
  { id: 'delivery-tail', stage: 'delivery', ms: 500, share: 0.99 },
] as const;

export const SYNC_PERFORMANCE_STAGES = [
  'local-write',
  'read',
  'write',
  'peer',
  'reconnect',
  'database',
  'delivery',
  'merge',
  'queue',
  'validate',
  'rebase',
  'hash',
  'sort',
  'encode',
  'digest',
  'notify',
  'transport',
  'schema',
  'outbox-materialize',
  'outbox-claim',
  'outbox-commit',
] as const;
export type SyncPerformanceStage = (typeof SYNC_PERFORMANCE_STAGES)[number];

export const SYNC_COHORTS = [
  'foreground',
  'background',
  'synthetic',
  'server',
  'unknown',
] as const;
export type SyncCohort = (typeof SYNC_COHORTS)[number];
export type MeasurementTimers = {
  readonly setTimeout: (run: () => void, ms: number) => unknown;
  readonly clearTimeout: (handle: unknown) => void;
};
type RecordMetric = (
  value: number,
  dimensions: Readonly<Record<string, string>>
) => boolean;

export type SyncMeasurement = ((success: boolean) => void) & {
  readonly discard: () => void;
};

const NO_MEASUREMENT: SyncMeasurement = Object.assign(() => undefined, {
  discard: () => undefined,
});

export function startSyncMeasurement(args: {
  readonly stage: SyncPerformanceStage;
  readonly cohort: SyncCohort;
  readonly now: () => number;
  readonly timers?: MeasurementTimers;
  readonly target: RecordMetric;
  readonly elapsedBeforeStartMs?: number;
}): SyncMeasurement {
  const alreadyElapsed = args.elapsedBeforeStartMs ?? 0;
  const start = args.now() - alreadyElapsed;
  const targets = SYNC_PERFORMANCE_TARGETS.filter(
    (target) => target.stage === args.stage
  );
  let settled = false;
  let finished = false;
  const recordTargets = (success: boolean, elapsed: number) => {
    if (settled) return;
    settled = true;
    for (const target of targets)
      args.target(1, {
        'app.sync.target': target.id,
        'app.sync.cohort': args.cohort,
        'app.outcome':
          !Number.isFinite(elapsed) || elapsed < 0
            ? 'unknown'
            : success && elapsed <= target.ms
              ? 'good'
              : 'bad',
      });
  };
  const deadline = Math.max(0, ...targets.map((target) => target.ms));
  if (deadline > 0 && alreadyElapsed > deadline)
    recordTargets(false, alreadyElapsed);
  const timer =
    deadline > 0 && !settled
      ? args.timers?.setTimeout(
          () => recordTargets(false, deadline),
          Math.max(0, deadline - alreadyElapsed)
        )
      : undefined;
  const finish = (success: boolean): void => {
    if (finished) return;
    finished = true;
    if (timer !== undefined) args.timers?.clearTimeout(timer);
    recordTargets(success, args.now() - start);
  };
  const discard = (): void => {
    if (finished) return;
    finished = true;
    settled = true;
    if (timer !== undefined) args.timers?.clearTimeout(timer);
  };
  return Object.assign(finish, { discard });
}

export const SYNC_TARGET_METRIC: MetricContract = {
  name: 'sync.work.target',
  description:
    'Operations judged at completion or deadline; unknown evidence never counts as good',
  type: 'counter',
  unit: '{operation}',
  environmentScoped: true,
  dimensions: {
    'app.sync.target': SYNC_PERFORMANCE_TARGETS.map((t) => t.id),
    'app.sync.cohort': SYNC_COHORTS,
    'app.outcome': ['good', 'bad', 'unknown'],
  },
};

const installedRecorder = stateCell<
  ReturnType<typeof createRecorder> | undefined
>(undefined);
type PendingMeasurement = { readonly finish: SyncMeasurement };
type MeasurementOptions = {
  readonly timers?: MeasurementTimers;
  readonly cohort?: () => SyncCohort;
};
function trackedMeasurement(
  pending: Set<PendingMeasurement>,
  complete: SyncMeasurement
): PendingMeasurement {
  const entry: PendingMeasurement = {
    finish: Object.assign(
      (success: boolean) => {
        pending.delete(entry);
        complete(success);
      },
      {
        discard: () => {
          pending.delete(entry);
          complete.discard();
        },
      }
    ),
  };
  return entry;
}
function createRecorder(now: () => number, options: MeasurementOptions) {
  const target = createMetric(SYNC_TARGET_METRIC);
  const pending = new Set<PendingMeasurement>();
  let closed = false;
  const unknown = (
    stage: SyncPerformanceStage,
    cohort = options.cohort?.() ?? 'unknown'
  ) => {
    if (closed) return;
    for (const value of SYNC_PERFORMANCE_TARGETS.filter(
      (value) => value.stage === stage
    ))
      target(1, {
        'app.sync.target': value.id,
        'app.sync.cohort': cohort,
        'app.outcome': 'unknown',
      });
  };
  const begin = (
    stage: SyncPerformanceStage,
    elapsedBeforeStartMs = 0,
    cohort = options.cohort?.() ?? 'unknown'
  ): SyncMeasurement => {
    if (closed) return NO_MEASUREMENT;
    if (!Number.isFinite(elapsedBeforeStartMs) || elapsedBeforeStartMs < 0) {
      unknown(stage, cohort);
      return NO_MEASUREMENT;
    }
    const complete = startSyncMeasurement({
      stage,
      cohort,
      elapsedBeforeStartMs,
      now,
      target,
      ...(options.timers === undefined ? {} : { timers: options.timers }),
    });
    const entry = trackedMeasurement(pending, complete);
    pending.add(entry);
    return entry.finish;
  };
  return {
    begin,
    unknown,
    capture: () => {
      const start = now();
      const cohort = options.cohort?.() ?? 'unknown';
      return (stage: SyncPerformanceStage) =>
        begin(stage, now() - start, cohort);
    },
    dispose: () => {
      closed = true;
      for (const entry of pending) entry.finish(false);
    },
  };
}
export function installSyncPerformance(
  now: () => number,
  options: MeasurementOptions = {}
): () => void {
  const installed = createRecorder(now, options);
  installedRecorder.write(installed);
  return () => {
    if (installedRecorder.read() === installed)
      installedRecorder.write(undefined);
    installed.dispose();
  };
}
export function beginSyncMeasurement(
  stage: SyncPerformanceStage,
  elapsedBeforeStartMs = 0
): SyncMeasurement {
  return (
    installedRecorder.read()?.begin(stage, elapsedBeforeStartMs) ??
    NO_MEASUREMENT
  );
}

export function captureSyncMeasurement(): (
  stage: SyncPerformanceStage
) => SyncMeasurement {
  return installedRecorder.read()?.capture() ?? (() => NO_MEASUREMENT);
}
export function recordUnknownSyncMeasurement(
  stage: SyncPerformanceStage
): void {
  installedRecorder.read()?.unknown(stage);
}

export function syncPerformanceEnabled(): boolean {
  return installedRecorder.read() !== undefined;
}
