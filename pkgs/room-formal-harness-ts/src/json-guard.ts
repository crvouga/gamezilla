export type Guard<T> = (value: unknown) => value is T;

export type Infer<G> = G extends Guard<infer T> ? T : never;

export type OptionalGuard<T> = Guard<T | undefined> & {
  readonly isOptional: true;
};

type Fields = Readonly<Record<string, Guard<unknown>>>;

type RequiredFields<S extends Fields> = {
  readonly [K in keyof S as S[K] extends OptionalGuard<unknown>
    ? never
    : K]: Infer<S[K]>;
};

type OptionalFields<S extends Fields> = {
  readonly [K in keyof S as S[K] extends OptionalGuard<unknown>
    ? K
    : never]?: Exclude<Infer<S[K]>, undefined>;
};

export type Shaped<S extends Fields> = RequiredFields<S> & OptionalFields<S>;

export function isRecord(
  value: unknown
): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function fieldOf(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

export const text: Guard<string> = (value): value is string =>
  typeof value === 'string';

export const num: Guard<number> = (value): value is number =>
  typeof value === 'number';

export const bool: Guard<boolean> = (value): value is boolean =>
  typeof value === 'boolean';

export const anything: Guard<unknown> = (_value): _value is unknown => true;

export function literal<V extends string | number | boolean>(
  expected: V
): Guard<V> {
  return (value): value is V => value === expected;
}

export function oneOf<V extends string>(options: readonly V[]): Guard<V> {
  return (value): value is V => options.some((option) => option === value);
}

export function optional<T>(guard: Guard<T>): OptionalGuard<T> {
  const check = (value: unknown): value is T | undefined =>
    value === undefined || guard(value);
  return Object.assign(check, { isOptional: true as const });
}

export function anyOf<T>(...guards: readonly Guard<T>[]): Guard<T> {
  return (value): value is T => guards.some((guard) => guard(value));
}

export function list<T>(item: Guard<T>): Guard<readonly T[]> {
  return (value): value is readonly T[] =>
    Array.isArray(value) && value.every((entry) => item(entry));
}

export function shape<S extends Fields>(fields: S): Guard<Shaped<S>> {
  return (value): value is Shaped<S> =>
    isRecord(value) &&
    Object.entries(fields).every(([key, guard]) => guard(value[key]));
}

export function parseWith<T>(guard: Guard<T>, value: unknown, what: string): T {
  if (guard(value)) return value;
  throw new TypeError(`${what} does not have the expected shape`);
}
