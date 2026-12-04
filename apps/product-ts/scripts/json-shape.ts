export type JsonRecord = Record<string, unknown>;

export function isJsonRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function requireRecord(value: unknown, what: string): JsonRecord {
  if (!isJsonRecord(value)) throw new Error(`expected ${what} to be an object`);
  return value;
}

export function requireArray(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`expected ${what} to be an array`);
  return value;
}

export function requireString(value: unknown, what: string): string {
  if (typeof value !== 'string') {
    throw new Error(`expected ${what} to be a string`);
  }
  return value;
}

export function requireNumber(value: unknown, what: string): number {
  if (typeof value !== 'number')
    throw new Error(`expected ${what} to be a number`);
  return value;
}

export function requireBoolean(value: unknown, what: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`expected ${what} to be a boolean`);
  }
  return value;
}

export function stringsOf(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}
