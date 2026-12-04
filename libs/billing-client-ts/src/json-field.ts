function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function jsonField(value: unknown, key: string): unknown {
  return isJsonRecord(value) ? value[key] : undefined;
}
