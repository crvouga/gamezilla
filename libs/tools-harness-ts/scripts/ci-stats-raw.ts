import { isJsonRecord, jsonField } from './json-fields';

export type RawJob = {
  name: string;
  conclusion: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  runner_name: string | null;
  steps: {
    name: string;
    conclusion: string | null;
    started_at: string | null;
    completed_at: string | null;
  }[];
};

export type RawRun = {
  databaseId: number;
  event: string;
  status: string;
  conclusion: string;
  createdAt: string;
  startedAt: string;
  updatedAt: string;
  headBranch: string;
};

export type RawRunner = {
  name: string;
  os: string;
  status: string;
  busy: boolean;
  labels: string[];
};

export type RawVariable = { name: string; value: string };

type Guard = (value: unknown) => boolean;

const isString: Guard = (value) => typeof value === 'string';
const isNumber: Guard = (value) => typeof value === 'number';
const isBoolean: Guard = (value) => typeof value === 'boolean';

function nullable(guard: Guard): Guard {
  return (value) => value === null || guard(value);
}

function listOf(guard: Guard): Guard {
  return (value) => Array.isArray(value) && value.every(guard);
}

function fieldsOf(spec: Readonly<Record<string, Guard>>): Guard {
  return (value) =>
    isJsonRecord(value) &&
    Object.entries(spec).every(([key, guard]) => guard(jsonField(value, key)));
}

function checked<T>(
  value: unknown,
  guard: (value: unknown) => value is T,
  what: string
): T {
  if (!guard(value))
    throw new TypeError(`unexpected ${what} record in GitHub output`);
  return value;
}

const RAW_STEP = fieldsOf({
  name: isString,
  conclusion: nullable(isString),
  started_at: nullable(isString),
  completed_at: nullable(isString),
});

const RAW_JOB = fieldsOf({
  name: isString,
  conclusion: nullable(isString),
  created_at: isString,
  started_at: nullable(isString),
  completed_at: nullable(isString),
  runner_name: nullable(isString),
  steps: listOf(RAW_STEP),
});

const RAW_RUN = fieldsOf({
  databaseId: isNumber,
  event: isString,
  status: isString,
  conclusion: isString,
  createdAt: isString,
  startedAt: isString,
  updatedAt: isString,
  headBranch: isString,
});

const RAW_RUNNER = fieldsOf({
  name: isString,
  os: isString,
  status: isString,
  busy: isBoolean,
  labels: listOf(isString),
});

const RAW_VARIABLE = fieldsOf({ name: isString, value: isString });

export function isRawJob(value: unknown): value is RawJob {
  return RAW_JOB(value);
}

export function isRawRun(value: unknown): value is RawRun {
  return RAW_RUN(value);
}

export function isRawRunner(value: unknown): value is RawRunner {
  return RAW_RUNNER(value);
}

export function isRawVariable(value: unknown): value is RawVariable {
  return RAW_VARIABLE(value);
}

/** Parses one JSON document that must be an array of `T` records. */
export function parseJsonArray<T>(
  text: string,
  guard: (value: unknown) => value is T,
  what: string
): T[] {
  const value: unknown = JSON.parse(text);
  if (!Array.isArray(value))
    throw new TypeError(`expected a JSON array of ${what} records`);
  return value.map((item) => checked(item, guard, what));
}

/** Parses newline-delimited JSON where every non-blank line is one `T` record. */
export function parseJsonLines<T>(
  text: string,
  guard: (value: unknown) => value is T,
  what: string
): T[] {
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => checked(JSON.parse(line), guard, what));
}
