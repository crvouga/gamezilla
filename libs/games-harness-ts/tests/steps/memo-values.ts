function isString(value: unknown): value is string {
  return typeof value === 'string';
}

export function memoString(value: unknown): string | undefined {
  return isString(value) ? value : undefined;
}

export function memoNumber(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

export function memoStrings(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items: readonly unknown[] = value;
  return items.every(isString) ? items : undefined;
}
