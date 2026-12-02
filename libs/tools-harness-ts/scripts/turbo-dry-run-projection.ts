import { posix } from 'node:path';
import {
  isBoolean,
  isRecord,
  isString,
  type JsonRecord,
  optional,
  parseJson,
  recordOf,
} from './json-narrow';
import { JsonValues } from './json-values';

export type DryRunTask = {
  readonly taskId: string;
  readonly hash: string;
  readonly command: string;
  readonly directory?: string | undefined;
  readonly dependencies?: unknown;
  readonly cache?:
    | { readonly status?: unknown; readonly source?: unknown }
    | undefined;
  readonly resolvedTaskDefinition?:
    | { readonly cache?: boolean | undefined }
    | undefined;
  readonly readsChange?: boolean;
};

export type GlobalCacheInputs = {
  readonly files?: Readonly<Record<string, string>>;
  readonly hashOfExternalDependencies?: string;
  readonly hashOfInternalDependencies?: string;
};

export type TurboDryRun = {
  readonly tasks: readonly DryRunTask[];
  readonly globalCacheInputs?: GlobalCacheInputs | undefined;
};

type RawDryRunTask = {
  readonly taskId: string;
  readonly hash: string;
  readonly command: string;
  readonly directory?: string;
  readonly dependencies?: unknown;
  readonly cache?: JsonRecord;
  readonly resolvedTaskDefinition?: { readonly cache?: boolean };
  readonly inputs?: unknown;
};

type DryRunState = {
  tasks?: DryRunTask[];
  globalCacheInputs?: GlobalCacheInputs;
};

const MAX_JSON_MEMBERS = 1_000_000;

const isOptionalRecord = optional(isRecord);
const isOptionalBoolean = optional(isBoolean);
const isOptionalString = optional(isString);
const isStringRecord = recordOf(isString);

function isResolvedDefinition(
  value: unknown
): value is { readonly cache?: boolean } {
  return isRecord(value) && isOptionalBoolean(value['cache']);
}

function isRawDryRunTask(value: unknown): value is RawDryRunTask {
  return (
    isRecord(value) &&
    isString(value['taskId']) &&
    isString(value['hash']) &&
    isString(value['command']) &&
    isOptionalString(value['directory']) &&
    isOptionalRecord(value['cache']) &&
    optional(isResolvedDefinition)(value['resolvedTaskDefinition'])
  );
}

function isGlobalCacheInputs(value: unknown): value is GlobalCacheInputs {
  return (
    isRecord(value) &&
    optional(isStringRecord)(value['files']) &&
    isOptionalString(value['hashOfExternalDependencies']) &&
    isOptionalString(value['hashOfInternalDependencies'])
  );
}

export function projectTurboDryRun(
  chunks: Iterable<string>,
  changedPaths?: readonly string[]
): TurboDryRun {
  const source = new JsonValues(chunks);
  try {
    return readDryRun(source, changedPaths);
  } finally {
    source.close();
  }
}

function readMember(
  source: JsonValues,
  changedPaths: readonly string[] | undefined,
  state: DryRunState
): void {
  const key: unknown = JSON.parse(source.value());
  if (typeof key !== 'string') throw new Error('turbo --dry=json: invalid key');
  source.consume(':');
  if (key === 'tasks') {
    if (state.tasks !== undefined)
      throw new Error('turbo --dry=json: duplicate tasks');
    state.tasks = readTasks(
      source,
      changedPaths === undefined ? undefined : new Set(changedPaths)
    );
  } else if (key === 'globalCacheInputs') {
    state.globalCacheInputs = parseJson(
      source.value(),
      isGlobalCacheInputs,
      'turbo --dry=json globalCacheInputs'
    );
  } else JSON.parse(source.value());
}

function readDryRun(
  source: JsonValues,
  changedPaths: readonly string[] | undefined
): TurboDryRun {
  source.consume('{');
  const state: DryRunState = {};
  for (
    let member = 0;
    member < MAX_JSON_MEMBERS && source.peek() !== '}';
    member++
  ) {
    if (member > 0) source.consume(',');
    readMember(source, changedPaths, state);
  }
  source.consume('}');
  if (source.peek() !== undefined)
    throw new Error('turbo --dry=json: trailing data');
  if (state.tasks === undefined)
    throw new Error('turbo --dry=json: missing tasks array');
  return { tasks: state.tasks, globalCacheInputs: state.globalCacheInputs };
}

function projectTask(
  task: RawDryRunTask,
  changedPaths: ReadonlySet<string> | undefined
): DryRunTask {
  return {
    taskId: task.taskId,
    hash: task.hash,
    command: task.command,
    directory: task.directory,
    dependencies: task.dependencies,
    cache:
      task.cache === undefined
        ? undefined
        : {
            status: task.cache['status'],
            source: task.cache['source'],
          },
    resolvedTaskDefinition:
      task.resolvedTaskDefinition === undefined
        ? undefined
        : {
            cache: task.resolvedTaskDefinition.cache,
          },
    ...(changedPaths === undefined
      ? {}
      : { readsChange: readsAny(task, changedPaths) }),
  };
}

function readTasks(
  source: JsonValues,
  changedPaths: ReadonlySet<string> | undefined
): DryRunTask[] {
  source.consume('[');
  const tasks: DryRunTask[] = [];
  for (
    let index = 0;
    index < MAX_JSON_MEMBERS && source.peek() !== ']';
    index++
  ) {
    if (index > 0) source.consume(',');
    const task: unknown = JSON.parse(source.value());
    if (!isRawDryRunTask(task))
      throw new Error('turbo --dry=json: invalid task');
    tasks.push(projectTask(task, changedPaths));
  }
  source.consume(']');
  return tasks;
}

function readsAny(
  task: { readonly directory?: string | undefined; readonly inputs?: unknown },
  paths: ReadonlySet<string>
): boolean {
  const inputs = task.inputs;
  if (typeof inputs !== 'object' || inputs === null) return false;
  const inputNames = Object.keys(inputs);
  if (inputNames.length === 0) return false;
  // No directory means the inputs cannot be resolved: assume the change is read.
  const directory = task.directory;
  if (directory === undefined) return true;
  return inputNames.some((input) => paths.has(posix.join(directory, input)));
}
