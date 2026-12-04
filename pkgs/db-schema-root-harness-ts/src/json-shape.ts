export type Decode<T> = (value: unknown, path: string) => T;

export function shapeError(path: string, expected: string): Error {
  return new Error(`${path} must be ${expected}`);
}

export function expectNumber(value: unknown, path: string): number {
  if (typeof value === 'number') return value;
  throw shapeError(path, 'a number');
}

export function expectString(value: unknown, path: string): string {
  if (typeof value === 'string') return value;
  throw shapeError(path, 'a string');
}

export function expectBoolean(value: unknown, path: string): boolean {
  if (typeof value === 'boolean') return value;
  throw shapeError(path, 'a boolean');
}

export function expectLiteral<T extends string>(
  value: unknown,
  path: string,
  options: readonly T[]
): T {
  const match = options.find((option) => option === value);
  if (match === undefined)
    throw shapeError(path, `one of ${options.join(', ')}`);
  return match;
}

export function expectRecord(value: unknown, path: string): object {
  if (typeof value === 'object' && value !== null && !Array.isArray(value))
    return value;
  throw shapeError(path, 'an object');
}

export function expectList(value: unknown, path: string): readonly unknown[] {
  if (Array.isArray(value)) return value;
  throw shapeError(path, 'an array');
}

export function listOf<T>(
  value: unknown,
  path: string,
  decode: Decode<T>
): readonly T[] {
  return expectList(value, path).map((entry, at) =>
    decode(entry, `${path}[${String(at)}]`)
  );
}

export function pairOf<A, B>(
  value: unknown,
  path: string,
  first: Decode<A>,
  second: Decode<B>
): readonly [A, B] {
  const [left, right, ...rest] = expectList(value, path);
  if (rest.length > 0 || left === undefined || right === undefined)
    throw shapeError(path, 'a pair');
  return [first(left, `${path}[0]`), second(right, `${path}[1]`)];
}

export function fieldOf(record: object, key: string, path: string): unknown {
  if (key in record) return Reflect.get(record, key);
  throw shapeError(`${path}.${key}`, 'present');
}

export function optionalFieldOf(record: object, key: string): unknown {
  return key in record ? Reflect.get(record, key) : undefined;
}

export function numberField(record: object, key: string, path: string): number {
  return expectNumber(fieldOf(record, key, path), `${path}.${key}`);
}

export function stringField(record: object, key: string, path: string): string {
  return expectString(fieldOf(record, key, path), `${path}.${key}`);
}

export function booleanField(
  record: object,
  key: string,
  path: string
): boolean {
  return expectBoolean(fieldOf(record, key, path), `${path}.${key}`);
}

export function literalField<T extends string>(
  record: object,
  key: string,
  path: string,
  options: readonly T[]
): T {
  return expectLiteral(fieldOf(record, key, path), `${path}.${key}`, options);
}

export function listField<T>(
  record: object,
  key: string,
  path: string,
  decode: Decode<T>
): readonly T[] {
  return listOf(fieldOf(record, key, path), `${path}.${key}`, decode);
}
