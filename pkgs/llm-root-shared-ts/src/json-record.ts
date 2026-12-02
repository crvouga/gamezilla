/** True for any non-null object, arrays included. */
export function isObjectValue(
  value: unknown
): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object';
}

/** True for a non-null object that is not an array. */
export function isPlainJsonObject(
  value: unknown
): value is Readonly<Record<string, unknown>> {
  return isObjectValue(value) && !Array.isArray(value);
}
