/** Returns a value a test set up, failing the test with `what` when it is missing. */
export function requiredValue<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`expected ${what} to be present`);
  }
  return value;
}
