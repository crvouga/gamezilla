import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

export type SqlOwner = {
  open: () => Promise<SqlClient>;
  close: () => Promise<void>;
  release: () => void;
  resetStore: () => Promise<void>;
};

export type SqlOwnerFactory = (args: { readonly dbName: string }) => SqlOwner;

function errorText(error: unknown): string {
  return error instanceof Error
    ? `${error.name} ${error.message}`
    : String(error);
}

export function isSqlOwnerCapacityError(error: unknown): boolean {
  const message = errorText(error);
  return (
    /cannot create file/i.test(message) ||
    /SAH pool is full|SQLITE_FULL|disk is full/i.test(message)
  );
}

export function isSqlOwnerWipeWorthyError(error: unknown): boolean {
  const message = errorText(error);
  if (isSqlOwnerCapacityError(error)) return false;
  return (
    /file is not a database/i.test(message) ||
    /not a database/i.test(message) ||
    /database disk image is malformed/i.test(message) ||
    /schema epoch/i.test(message) ||
    /migrateLocalSchema failed/i.test(message) ||
    /ensureDomainTables\/migrate/i.test(message)
  );
}
