/**
 * Narrows an unknown value to a non-null object at runtime. Arrays pass too,
 * so callers must still check the keys they read.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
