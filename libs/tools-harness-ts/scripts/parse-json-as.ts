export function parseJsonAs<T>(
  text: string,
  isExpected: (value: unknown) => value is T
): T {
  const parsed: unknown = JSON.parse(text);
  if (!isExpected(parsed))
    throw new TypeError('JSON does not have the expected shape');
  return parsed;
}
