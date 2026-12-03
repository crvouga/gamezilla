export function isObjectValue(
  value: unknown
): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object';
}

export function isPlainJsonObject(
  value: unknown
): value is Readonly<Record<string, unknown>> {
  return isObjectValue(value) && !Array.isArray(value);
}
