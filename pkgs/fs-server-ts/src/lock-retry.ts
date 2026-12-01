// @io-wall-ok timers
export const LOCK_ATTEMPTS = 20;
export const LOCK_RETRY_MS = 250;

const LOCKED_CODES = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY']);

export function isLocked(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    LOCKED_CODES.has(String((error as { readonly code?: unknown }).code))
  );
}

export function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
