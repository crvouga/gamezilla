import { PubSubClosedError } from '@pkgs/pubsub-root-shared-ts/pubsub-closed-error';
import { errorChainMessageMatches } from './error-cause-chain';

const SQLITE_CLOSED_PATTERN =
  /closed database|database has closed|already closed|database is closed|database is locked/i;

export function isPubSubClosedError(error: unknown): boolean {
  return (
    error instanceof PubSubClosedError ||
    (error instanceof Error && error.name === 'PubSubClosedError')
  );
}

export function isSqliteClosedError(error: unknown): boolean {
  return errorChainMessageMatches(error, SQLITE_CLOSED_PATTERN);
}

export function warnPush(message: string, ...details: unknown[]): void {
  const error = details[details.length - 1];
  if (isPubSubClosedError(error) || isSqliteClosedError(error)) return;
  console.warn(message, ...details);
}
