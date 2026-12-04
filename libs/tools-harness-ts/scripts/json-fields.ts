export type JsonRecord = Readonly<Record<string, unknown>>;

export function isJsonRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function jsonField(value: unknown, key: string): unknown {
  return isJsonRecord(value) ? value[key] : undefined;
}

export function jsonString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function jsonRecordField(
  value: unknown,
  key: string
): JsonRecord | undefined {
  const field = jsonField(value, key);
  return isJsonRecord(field) ? field : undefined;
}

export function requiredString(value: unknown, key: string): string {
  const field = jsonString(jsonField(value, key));
  if (field === undefined)
    throw new TypeError(`expected a string field named ${key}`);
  return field;
}

export function requiredNumber(value: unknown, key: string): number {
  const field = jsonField(value, key);
  if (typeof field !== 'number')
    throw new TypeError(`expected a number field named ${key}`);
  return field;
}

export function jsonArrayField(
  value: unknown,
  key: string
): readonly unknown[] | undefined {
  const field = jsonField(value, key);
  return Array.isArray(field) ? field : undefined;
}

export function jsonStringArray(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const strings = value.filter(
    (entry): entry is string => typeof entry === 'string'
  );
  return strings.length === value.length ? strings : undefined;
}
