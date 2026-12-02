/** Narrows a value the caller knows is present; a missing value fails loudly with `what` named. */
export function requiredValue<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`expected ${what} to be present`);
  }
  return value;
}
