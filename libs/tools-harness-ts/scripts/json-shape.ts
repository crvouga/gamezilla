export type JsonObject = Readonly<Record<string, unknown>>;

export type TaskConfig = {
  readonly dependsOn?: readonly string[] | undefined;
  readonly cache?: boolean | undefined;
  readonly inputs?: readonly string[] | undefined;
  readonly outputs?: readonly string[] | undefined;
  readonly env?: readonly string[] | undefined;
};

export type TaskTable = Readonly<Record<string, TaskConfig>>;

export function jsonObject(value: unknown, what: string): JsonObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new TypeError(`${what} must be a JSON object`);
  return Object.fromEntries(Object.entries(value));
}

export function jsonObjectFromText(text: string, what: string): JsonObject {
  const parsed: unknown = JSON.parse(text);
  return jsonObject(parsed, what);
}

export function requiredString(value: unknown, what: string): string {
  if (typeof value === 'string') return value;
  throw new TypeError(`${what} must be a string`);
}

export function optionalString(
  value: unknown,
  what: string
): string | undefined {
  return value === undefined ? undefined : requiredString(value, what);
}

export function requiredNumber(value: unknown, what: string): number {
  if (typeof value === 'number') return value;
  throw new TypeError(`${what} must be a number`);
}

export function optionalNumber(
  value: unknown,
  what: string
): number | undefined {
  return value === undefined ? undefined : requiredNumber(value, what);
}

export function optionalBoolean(
  value: unknown,
  what: string
): boolean | undefined {
  if (value === undefined || typeof value === 'boolean') return value;
  throw new TypeError(`${what} must be a boolean`);
}

export function stringList(value: unknown, what: string): readonly string[] {
  if (
    Array.isArray(value) &&
    value.every((item): item is string => typeof item === 'string')
  )
    return value;
  throw new TypeError(`${what} must be a list of strings`);
}

export function optionalStringList(
  value: unknown,
  what: string
): readonly string[] | undefined {
  return value === undefined ? undefined : stringList(value, what);
}

export function stringRecord(
  value: unknown,
  what: string
): Readonly<Record<string, string>> {
  const entries = Object.entries(jsonObject(value, what));
  if (
    entries.every(
      (entry): entry is [string, string] => typeof entry[1] === 'string'
    )
  )
    return Object.fromEntries(entries);
  throw new TypeError(`${what} must map names to strings`);
}

export function taskConfig(value: unknown, what: string): TaskConfig {
  const task = jsonObject(value, what);
  return {
    dependsOn: optionalStringList(task['dependsOn'], `${what}.dependsOn`),
    cache: optionalBoolean(task['cache'], `${what}.cache`),
    inputs: optionalStringList(task['inputs'], `${what}.inputs`),
    outputs: optionalStringList(task['outputs'], `${what}.outputs`),
    env: optionalStringList(task['env'], `${what}.env`),
  };
}

export function taskTable(value: unknown, what: string): TaskTable {
  return Object.fromEntries(
    Object.entries(jsonObject(value, what)).map(
      ([name, task]): [string, TaskConfig] => [
        name,
        taskConfig(task, `${what}.${name}`),
      ]
    )
  );
}
