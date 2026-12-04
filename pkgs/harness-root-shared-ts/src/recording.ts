export const RECORDING_VERSION = 6 as const;

export type Step = {
  readonly action: string;
  readonly args: readonly unknown[];
};

export type RecordingMeta = {
  readonly system: string;
  readonly runtime?: string;
};

export type Recording = {
  readonly version: typeof RECORDING_VERSION;
  readonly seed: number | string;
  readonly args: unknown;
  readonly steps: readonly Step[];
  readonly meta: RecordingMeta;
};

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function isArrayOf<T>(
  value: unknown,
  guard: (item: unknown) => item is T
): value is readonly T[] {
  return Array.isArray(value) && value.every(guard);
}

function isStep(value: unknown): value is Step {
  return (
    isObject(value) &&
    'action' in value &&
    typeof value.action === 'string' &&
    'args' in value &&
    Array.isArray(value.args)
  );
}

function isRecordingMeta(value: unknown): value is RecordingMeta {
  return (
    isObject(value) &&
    'system' in value &&
    typeof value.system === 'string' &&
    (!('runtime' in value) ||
      value.runtime === undefined ||
      typeof value.runtime === 'string')
  );
}

function hasRecordingHeader(value: object): boolean {
  return (
    'version' in value &&
    value.version === RECORDING_VERSION &&
    'seed' in value &&
    (typeof value.seed === 'number' || typeof value.seed === 'string') &&
    'args' in value
  );
}

function isRecording(value: unknown): value is Recording {
  return (
    isObject(value) &&
    hasRecordingHeader(value) &&
    'steps' in value &&
    isArrayOf(value.steps, isStep) &&
    'meta' in value &&
    isRecordingMeta(value.meta)
  );
}

function versionOf(value: unknown): unknown {
  if (isObject(value) && 'version' in value) return value.version;
  return typeof value;
}

export function parseRecording(raw: string | Recording): Recording {
  const obj: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const version = versionOf(obj);
  if (version !== RECORDING_VERSION) {
    throw new Error(
      `parseRecording: expected Recording v${String(RECORDING_VERSION)} (got ${String(version)})`
    );
  }
  if (!isRecording(obj)) {
    throw new Error(
      `parseRecording: malformed Recording v${String(RECORDING_VERSION)}`
    );
  }
  return obj;
}

export function stringifyRecording(repro: Recording): string {
  return JSON.stringify(repro);
}
