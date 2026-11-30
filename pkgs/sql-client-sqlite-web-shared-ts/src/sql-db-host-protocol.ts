export const SQL_DB_HOST_PROTOCOL_VERSION = 1;

export function sqlDbHostSharedWorkerName(
  protocolVersion: number = SQL_DB_HOST_PROTOCOL_VERSION
): string {
  return `sql-db-host-v${protocolVersion}`;
}
