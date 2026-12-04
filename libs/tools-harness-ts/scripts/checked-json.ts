export type JsonRecord = Readonly<Record<string, unknown>>;

export function isJsonRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function requireRecord(value: unknown, what: string): JsonRecord {
  if (!isJsonRecord(value)) {
    throw new Error(`expected ${what} to be a JSON object`);
  }
  return value;
}

export function requireString(value: unknown, what: string): string {
  if (typeof value !== 'string') {
    throw new Error(`expected ${what} to be a string`);
  }
  return value;
}

export function requireBoolean(value: unknown, what: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`expected ${what} to be a boolean`);
  }
  return value;
}

export function requireArray(value: unknown, what: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`expected ${what} to be an array`);
  }
  return value;
}

export function requireStringArray(
  value: unknown,
  what: string
): readonly string[] {
  return requireArray(value, what).map((item, index) =>
    requireString(item, `${what}[${String(index)}]`)
  );
}

export function requireNumberArray(
  value: unknown,
  what: string
): readonly number[] {
  return requireArray(value, what).map((item, index) => {
    if (typeof item !== 'number') {
      throw new Error(`expected ${what}[${String(index)}] to be a number`);
    }
    return item;
  });
}

export function requireStringRecord(
  value: unknown,
  what: string
): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(requireRecord(value, what))) {
    out[key] = requireString(item, `${what}.${key}`);
  }
  return out;
}

export function optionalOf<T>(
  value: unknown,
  read: (present: unknown) => T
): T | undefined {
  return value === undefined ? undefined : read(value);
}

export function requireNumber(value: unknown, what: string): number {
  if (typeof value !== 'number') {
    throw new Error(`expected ${what} to be a number`);
  }
  return value;
}
