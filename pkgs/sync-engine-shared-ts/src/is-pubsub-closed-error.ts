import { PubSubClosedError } from '@pkgs/pubsub-root-shared-ts/pubsub-closed-error';
import { errorCauseChain } from './storage-full-error';

export function isPubSubClosedError(error: unknown): boolean {
  return (
    error instanceof PubSubClosedError ||
    (error instanceof Error && error.name === 'PubSubClosedError')
  );
}

const SQLITE_CLOSED_MESSAGE_RE =
  /closed database|database has closed|already closed|database is closed|database is locked/i;

export function isSqliteClosedError(error: unknown): boolean {
  return errorCauseChain(error).some((link) =>
    SQLITE_CLOSED_MESSAGE_RE.test(errorMessage(link))
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function warnPush(message: string, ...details: unknown[]): void {
  const error = details[details.length - 1];
  if (isPubSubClosedError(error) || isSqliteClosedError(error)) return;
  console.warn(message, ...details);
}
