export function isRecordLike(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function fieldOf(value: unknown, key: string): unknown {
  return isRecordLike(value) ? value[key] : undefined;
}
