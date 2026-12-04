import { AssertCrashError } from './assert-crash-error';

export function present<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new AssertCrashError(`expected ${what} to be present`, { what });
  }
  return value;
}
