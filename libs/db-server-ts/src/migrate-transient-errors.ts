function errorCode(error: Error): string | undefined {
  if (!('code' in error)) return undefined;
  const code = error.code;
  return typeof code === 'string' ? code : undefined;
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
    isPostgresConnectionLimitError(error) ||
    isPostgresDeadlockError(error) ||
    isPostgresLockTimeoutError(error)
  );
}

export function transientMigrateRetryReason(error: unknown): string {
  if (isPostgresDeadlockError(error)) return 'deadlock';
  if (isPostgresLockTimeoutError(error)) return 'lock timeout';
  return 'connection limit';
}
