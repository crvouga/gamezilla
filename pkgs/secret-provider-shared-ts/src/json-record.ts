/** Narrows a parsed JSON value to a plain object; arrays and null are not records. */
export function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
