import { requireArray, requireNumber, requireString } from './json-shape';

export function nullableOf<T>(
  value: unknown,
  read: (value: unknown, what: string) => T,
  what: string
): T | null {
  return value === null ? null : read(value, what);
}

export function oneOf<T extends string>(
  value: unknown,
  options: readonly T[],
  what: string
): T {
  const text = requireString(value, what);
  const found = options.find((option) => option === text);
  if (found === undefined)
    throw new Error(`expected ${what} to be one of ${options.join(', ')}`);
  return found;
}

export function numbersOf(value: unknown, what: string): number[] {
  return requireArray(value, what).map((item, index) =>
    requireNumber(item, `${what}[${String(index)}]`)
  );
}
