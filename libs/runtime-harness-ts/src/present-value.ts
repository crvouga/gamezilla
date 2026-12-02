/** Narrows a value the caller knows exists; a missing value fails loudly with `what` named. */
export function requirePresent<T>(
  value: T | null | undefined,
  what: string
): T {
  if (value === null || value === undefined) {
    throw new Error(`expected ${what} to be present`);
  }
  return value;
}
