import { PubSubClosedError } from '@pkgs/pubsub-root-shared-ts/pubsub-closed-error';

export function isPubSubClosedError(error: unknown): boolean {
  return (
    error instanceof PubSubClosedError ||
    (error instanceof Error && error.name === 'PubSubClosedError')
  );
}

export function isSqliteClosedError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  if (
    /closed database|database has closed|already closed|database is closed|database is locked/i.test(
      message
    )
  ) {
    return true;
  }
  return error instanceof Error && error.cause !== undefined
    ? isSqliteClosedError(error.cause)
    : false;
}

export function warnPush(message: string, ...details: unknown[]): void {
  const error = details[details.length - 1];
  if (isPubSubClosedError(error) || isSqliteClosedError(error)) return;
  console.warn(message, ...details);
}
