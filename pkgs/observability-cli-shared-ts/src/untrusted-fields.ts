export type Fields = Readonly<Record<string, unknown>>;

export function fieldsOf(value: unknown): Fields | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  return Object.fromEntries(Object.entries(value));
}

export function textOf(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function numberOf(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

export function recordsOf(value: unknown): readonly Fields[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(fieldsOf)
    .filter((item): item is Fields => item !== undefined);
}
