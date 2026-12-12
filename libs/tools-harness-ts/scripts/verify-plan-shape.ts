import type { VerifyPlan, VerifyShard, VerifyTask } from './verify-shards';

export type PlanContext = {
  readonly unitBatches?: readonly string[];
  readonly secretsRange: string;
  readonly platformKey: string;
};
export type PlatformKey = {
  readonly platform: string;
  readonly arch: string;
  readonly bun: string;
};

const SOURCES: readonly unknown[] = [null, 'LOCAL', 'REMOTE'];
const DURATION_SOURCES: readonly unknown[] = ['history', 'family', 'fallback'];
const STAGES: readonly unknown[] = [
  'prerequisites',
  'verifications',
  'consumers',
];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function arrayOf<Item>(
  value: unknown,
  guard: (item: unknown) => item is Item
): value is Item[] {
  return Array.isArray(value) && value.every(guard);
}

function isStrings(value: unknown): value is string[] {
  return arrayOf(value, (item): item is string => typeof item === 'string');
}

function hasTaskIdentity(value: Record<string, unknown>): boolean {
  return (
    typeof value['taskId'] === 'string' &&
    typeof value['hash'] === 'string' &&
    typeof value['hit'] === 'boolean' &&
    SOURCES.includes(value['source']) &&
    isStrings(value['dependencies'])
  );
}

function hasTaskCommand(value: Record<string, unknown>): boolean {
  return (
    typeof value['command'] === 'string' &&
    typeof value['directory'] === 'string' &&
    typeof value['seconds'] === 'number' &&
    DURATION_SOURCES.includes(value['durationSource']) &&
    (value['cacheable'] === undefined ||
      typeof value['cacheable'] === 'boolean')
  );
}

function isTask(value: unknown): value is VerifyTask {
  return isRecord(value) && hasTaskIdentity(value) && hasTaskCommand(value);
}

function isShard(value: unknown): value is VerifyShard {
  return (
    isRecord(value) &&
    typeof value['index'] === 'number' &&
    STAGES.includes(value['stage']) &&
    typeof value['seconds'] === 'number' &&
    arrayOf(value['tasks'], isTask)
  );
}

function isPlan(value: unknown): value is VerifyPlan {
  return (
    isRecord(value) &&
    value['version'] === 2 &&
    arrayOf(value['tasks'], isTask) &&
    arrayOf(value['shards'], isShard)
  );
}

export function readVerifyPlan(text: string): VerifyPlan {
  const parsed: unknown = JSON.parse(text);
  if (!isPlan(parsed)) throw new Error('Invalid Verify plan');
  return parsed;
}

export function readPlanContext(text: string): PlanContext {
  const parsed: unknown = JSON.parse(text);
  if (
    !isRecord(parsed) ||
    (parsed['unitBatches'] !== undefined &&
      !isStrings(parsed['unitBatches'])) ||
    typeof parsed['secretsRange'] !== 'string' ||
    typeof parsed['platformKey'] !== 'string'
  )
    throw new Error('Invalid Verify plan context');
  return {
    ...(isStrings(parsed['unitBatches'])
      ? { unitBatches: parsed['unitBatches'] }
      : {}),
    secretsRange: parsed['secretsRange'],
    platformKey: parsed['platformKey'],
  };
}

export function readPlatformKey(text: string): PlatformKey {
  const parsed: unknown = JSON.parse(text);
  if (
    !isRecord(parsed) ||
    typeof parsed['platform'] !== 'string' ||
    typeof parsed['arch'] !== 'string' ||
    typeof parsed['bun'] !== 'string'
  )
    throw new Error('Invalid platform key');
  return {
    platform: parsed['platform'],
    arch: parsed['arch'],
    bun: parsed['bun'],
  };
}
