import { HttpAbortError } from './http-abort-error';
import { HttpNetworkError } from './http-network-error';

export function isHttpAbortError(err: unknown): boolean {
  if (err instanceof HttpAbortError) return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  if (
    typeof DOMException !== 'undefined' &&
    err instanceof DOMException &&
    err.name === 'AbortError'
  ) {
    return true;
  }
  return false;
}

export function classifyHttpFetchError(err: unknown): Error {
  if (err instanceof HttpNetworkError || err instanceof HttpAbortError) {
    return err;
  }
  if (isHttpAbortError(err)) {
    return new HttpAbortError(
      err instanceof Error ? err.message : 'The operation was aborted',
      err
    );
  }
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'HTTP request failed';
  return new HttpNetworkError(message, err);
}
