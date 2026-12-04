export const TRANSIENT_CONNECTION_ERROR =
  'The connection is currently unavailable.';

export function isTransientConnectionError(error: string | null): boolean {
  return error === TRANSIENT_CONNECTION_ERROR;
}
