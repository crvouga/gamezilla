export type Guard<T> = (value: unknown) => value is T;

export type Infer<G> = G extends Guard<infer T> ? T : never;

type Fields = Readonly<Record<string, Guard<unknown>>>;

export type Shaped<S extends Fields> = {
  readonly [K in keyof S]: Infer<S[K]>;
};

export const isJsonRecord: Guard<Readonly<Record<string, unknown>>> = (
  value
): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const text: Guard<string> = (value): value is string =>
  typeof value === 'string';

export const nonEmptyText: Guard<string> = (value): value is string =>
  typeof value === 'string' && value.trim() !== '';

export const num: Guard<number> = (value): value is number =>
  typeof value === 'number';

export const bool: Guard<boolean> = (value): value is boolean =>
  typeof value === 'boolean';

export function literal<V extends string | number | boolean>(
  expected: V
): Guard<V> {
  return (value): value is V => value === expected;
}

export function oneOf<V extends string>(options: readonly V[]): Guard<V> {
  return (value): value is V => options.some((option) => option === value);
}

export function optional<T>(guard: Guard<T>): Guard<T | undefined> {
  return (value): value is T | undefined => value === undefined || guard(value);
}

export function nullable<T>(guard: Guard<T>): Guard<T | null> {
  return (value): value is T | null => value === null || guard(value);
}

export function either<A, B>(first: Guard<A>, second: Guard<B>): Guard<A | B> {
  return (value): value is A | B => first(value) || second(value);
}

export function list<T>(item: Guard<T>): Guard<readonly T[]> {
  return (value): value is readonly T[] =>
    Array.isArray(value) && value.every((entry) => item(entry));
}

export function dict<T>(item: Guard<T>): Guard<Readonly<Record<string, T>>> {
  return (value): value is Readonly<Record<string, T>> =>
    isJsonRecord(value) && Object.values(value).every((entry) => item(entry));
}

export function shape<S extends Fields>(fields: S): Guard<Shaped<S>> {
  return (value): value is Shaped<S> =>
    isJsonRecord(value) &&
    Object.entries(fields).every(([key, guard]) => guard(value[key]));
}

export function fieldOf(value: unknown, key: string): unknown {
  return isJsonRecord(value) ? value[key] : undefined;
}

export function parseShape<T>(
  guard: Guard<T>,
  value: unknown,
  what: string
): T {
  if (guard(value)) return value;
  throw new TypeError(`${what} does not have the expected shape`);
}
