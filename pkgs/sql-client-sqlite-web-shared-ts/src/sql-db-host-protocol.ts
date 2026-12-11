export const SQL_DB_HOST_PROTOCOL_VERSION = 1;

export function sqlDbHostSharedWorkerName(
  protocolVersion: number = SQL_DB_HOST_PROTOCOL_VERSION,
  successor = 0
): string {
  const name = `sql-db-host-v${protocolVersion}`;
  return successor === 0 ? name : `${name}-successor-${successor}`;
}

export function sqlDbHostPageLockPrefix(workerName: string): string {
  return `${workerName}:page`;
}

export function liveSqlDbHostSuccessor(
  protocolVersion: number,
  heldLocks: readonly string[]
): number {
  const prefix = `${sqlDbHostSharedWorkerName(protocolVersion)}-successor-`;
  return heldLocks.reduce((newest, lock) => {
    if (!lock.startsWith(prefix)) return newest;
    const successor = Number.parseInt(lock.slice(prefix.length), 10);
    return Number.isNaN(successor) ? newest : Math.max(newest, successor);
  }, 0);
}
