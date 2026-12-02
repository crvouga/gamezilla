/** Narrows parsed JSON to a plain object at runtime; arrays and null are refused. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
