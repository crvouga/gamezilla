export function isMergeableArgs(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return isMergeableArgs(value);
}

export function spreadableArgs(value: unknown): object {
  return typeof value === 'object' && value !== null ? value : {};
}
