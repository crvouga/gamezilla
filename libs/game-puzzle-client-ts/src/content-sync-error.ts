/** The transport's one-miss message. The session is still online. */
export const TRANSIENT_CONNECTION_ERROR =
  'The connection is currently unavailable.';

/** A single missed request while the device is still online. Not a failed save. */
export function isTransientConnectionError(error: string | null): boolean {
  return error === TRANSIENT_CONNECTION_ERROR;
}
