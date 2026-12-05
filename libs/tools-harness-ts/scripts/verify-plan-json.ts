import {
  asBoolean,
  asNumber,
  asRecord,
  asString,
  asStringArray,
  type Checked,
  requiredField,
} from './json-checks';
import type { VerifyPlan, VerifyShard, VerifyTask } from './verify-shards';

const STAGES: readonly VerifyShard['stage'][] = [
  'prerequisites',
  'verifications',
  'consumers',
];

const DURATION_SOURCES: readonly VerifyTask['durationSource'][] = [
  'history',
  'family',
  'fallback',
];

function oneOf<T extends string>(options: readonly T[]): Checked<T> {
  return (value, what) => {
    const match = options.find((option) => option === value);
    if (match === undefined)
      throw new TypeError(`${what} must be one of ${options.join(', ')}`);
    return match;
  };
}

const sourceOf = oneOf<'LOCAL' | 'REMOTE'>(['LOCAL', 'REMOTE']);
const stageOf = oneOf(STAGES);
const durationSourceOf = oneOf(DURATION_SOURCES);

function taskOf(value: unknown, what: string): VerifyTask {
  const task = asRecord(value, what);
  const source = task['source'];
  const cacheable = task['cacheable'];
  return {
    taskId: requiredField(task, 'taskId', asString, what),
    hash: requiredField(task, 'hash', asString, what),
    hit: requiredField(task, 'hit', asBoolean, what),
    source: source === null ? null : sourceOf(source, `${what}.source`),
    ...(cacheable === undefined
      ? {}
      : { cacheable: asBoolean(cacheable, `${what}.cacheable`) }),
    dependencies: requiredField(task, 'dependencies', asStringArray, what),
    command: requiredField(task, 'command', asString, what),
    directory: requiredField(task, 'directory', asString, what),
    seconds: requiredField(task, 'seconds', asNumber, what),
    durationSource: requiredField(
      task,
      'durationSource',
      durationSourceOf,
      what
    ),
  };
}

function tasksOf(value: unknown, what: string): readonly VerifyTask[] {
  if (!Array.isArray(value)) throw new TypeError(`${what} must be an array`);
  return value.map((task, index) => taskOf(task, `${what}[${index}]`));
}

function shardOf(value: unknown, what: string): VerifyShard {
  const shard = asRecord(value, what);
  return {
    index: requiredField(shard, 'index', asNumber, what),
    stage: requiredField(shard, 'stage', stageOf, what),
    seconds: requiredField(shard, 'seconds', asNumber, what),
    tasks: tasksOf(shard['tasks'], `${what}.tasks`),
  };
}

function shardsOf(value: unknown): readonly VerifyShard[] {
  if (!Array.isArray(value))
    throw new TypeError('plan.shards must be an array');
  return value.map((shard, index) => shardOf(shard, `plan.shards[${index}]`));
}

export function verifyPlanOf(value: unknown): VerifyPlan {
  const plan = asRecord(value, 'verify plan');
  if (plan['version'] !== 2)
    throw new TypeError('verify plan must be version 2');
  return {
    version: 2,
    tasks: tasksOf(plan['tasks'], 'plan.tasks'),
    shards: shardsOf(plan['shards']),
  };
}
