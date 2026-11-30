import type { Database } from '@crvouga/mockingbird-service-postgres';
import { sqliteJsonInstallStatementsForMockingbirdPostgres } from './json-functions-sql';

export type InstallMockingbirdPostgresSqliteCompatOptions = {
  readonly db: Database;
};

export function installMockingbirdPostgresSqliteCompat(
  opts: InstallMockingbirdPostgresSqliteCompatOptions
): void {
  for (const statement of sqliteJsonInstallStatementsForMockingbirdPostgres()) {
    opts.db.exec(statement);
  }
}
