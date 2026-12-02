import { AssertCrashError } from './assert-crash-error';

/** Narrows a value that the caller knows exists; a missing value fails loudly with `what` named. */
export function present<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new AssertCrashError(`expected ${what} to be present`, { what });
  }
  return value;
}
