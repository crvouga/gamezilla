export type JsonRecord = Readonly<Record<string, unknown>>;

export type Guard<T> = (value: unknown) => value is T;

export function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isString(value: unknown): value is string {
  return typeof value === 'string';
}

export function isNumber(value: unknown): value is number {
  return typeof value === 'number';
}

export function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

export function nullable<T>(guard: Guard<T>): Guard<T | null> {
  return (value: unknown): value is T | null => value === null || guard(value);
}

export function optional<T>(guard: Guard<T>): Guard<T | undefined> {
  return (value: unknown): value is T | undefined =>
    value === undefined || guard(value);
}

export function arrayOf<T>(guard: Guard<T>): Guard<readonly T[]> {
  return (value: unknown): value is readonly T[] =>
    Array.isArray(value) && value.every((item: unknown) => guard(item));
}

export function recordOf<T>(
  guard: Guard<T>
): Guard<Readonly<Record<string, T>>> {
  return (value: unknown): value is Readonly<Record<string, T>> =>
    isRecord(value) && Object.values(value).every((item) => guard(item));
}

export function parseJson<T>(text: string, guard: Guard<T>, what: string): T {
  const value: unknown = JSON.parse(text);
  if (!guard(value)) throw new TypeError(`${what} has an unexpected shape`);
  return value;
}
