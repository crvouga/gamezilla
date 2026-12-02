/** Runtime checks for JSON read from the CLI, GitHub and Tempo; each narrows `unknown` without an assertion. */

export function isRecord(
  value: unknown
): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

export function isString(value: unknown): value is string {
  return typeof value === 'string';
}

export function isNumber(value: unknown): value is number {
  return typeof value === 'number';
}

export function isOptional(
  value: unknown,
  check: (candidate: unknown) => boolean
): boolean {
  return value === undefined || check(value);
}

export function parseJson(text: string): unknown {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return null;
  }
}

/** Keeps the items that pass `isItem`, and refuses a value that is not an array of them at all. */
export function checkedItems<T>(
  value: unknown,
  isItem: (candidate: unknown) => candidate is T,
  what: string
): readonly T[] {
  if (!Array.isArray(value) || !value.every(isItem)) {
    throw new Error(`expected ${what}, got something this tool cannot read`);
  }
  return value.filter(isItem);
}
