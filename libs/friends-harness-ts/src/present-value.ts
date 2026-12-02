/** Returns the value, or fails loudly when a required harness lookup came back empty. */
export function presentValue<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`expected ${what} to be present`);
  }
  return value;
}
