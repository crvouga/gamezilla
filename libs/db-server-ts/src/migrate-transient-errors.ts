function errorCode(error: Error): string | undefined {
  if (!('code' in error)) return undefined;
  const code = error.code;
  return typeof code === 'string' ? code : undefined;
}

const POSTGRES_DISCONNECT_CODES = new Set([
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  '57P01',
  '57P02',
  '57P03',
]);

export function isPostgresDisconnectError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = errorCode(error);
  return (
    (code !== undefined && POSTGRES_DISCONNECT_CODES.has(code)) ||
    error.message === 'Connection terminated unexpectedly' ||
    error.message ===
      'Client has encountered a connection error and is not queryable'
  );
}

export function isPostgresConnectionLimitError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  if (
    msg.includes('too many clients') ||
    msg.includes('remaining connection slots')
  ) {
    return true;
  }
  return errorCode(error) === '53300';
}

export function isPostgresDeadlockError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (errorCode(error) === '40P01') return true;
  return error.message.toLowerCase().includes('deadlock detected');
}

export function isPostgresLockTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (errorCode(error) === '55P03') return true;
  const msg = error.message.toLowerCase();
  return (
    msg.includes('lock timeout') ||
    msg.includes('canceling statement due to lock')
  );
}

export function isPostgresTransientMigrateError(error: unknown): boolean {
  return (
    isPostgresDisconnectError(error) ||
    isPostgresConnectionLimitError(error) ||
    isPostgresDeadlockError(error) ||
    isPostgresLockTimeoutError(error)
  );
}

export function transientMigrateRetryReason(error: unknown): string {
  if (isPostgresDeadlockError(error)) return 'deadlock';
  if (isPostgresLockTimeoutError(error)) return 'lock timeout';
  if (isPostgresDisconnectError(error)) return 'connection lost';
  return 'connection limit';
}
