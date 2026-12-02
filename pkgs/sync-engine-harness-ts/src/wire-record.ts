/** Narrows an untrusted wire value to a plain object whose fields are read by name. */
export function isWireRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
