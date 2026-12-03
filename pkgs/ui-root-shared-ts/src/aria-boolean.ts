export function ariaBoolean(
  value: boolean | undefined
): 'true' | 'false' | undefined {
  if (value === undefined) return undefined;
  return value ? 'true' : 'false';
}
