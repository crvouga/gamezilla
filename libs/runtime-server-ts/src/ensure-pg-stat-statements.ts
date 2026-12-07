import { pgStatStatementsExtensionSql } from '@pkgs/db-schema-postgres-shared-ts/emit';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';

type PresentRow = { readonly present: boolean | string };

export type EnsurePgStatStatementsDb = {
  query(statement: Sql<PresentRow>): Promise<PresentRow[]>;
  run(statement: Sql<void>): Promise<unknown>;
};

export type EnsurePgStatStatementsDeps = {
  readonly sqlClient: EnsurePgStatStatementsDb;
  readonly dbScope: PostgresDbScope;
  readonly logger: Logger;
};

function isPresent(value: boolean | string | undefined): boolean {
  return value === true || value === 't' || value === 'true';
}

export async function ensurePgStatStatements(
  deps: EnsurePgStatStatementsDeps
): Promise<void> {
  if (deps.dbScope.schema !== 'public') return;
  const installed = await deps.sqlClient.query(sql<PresentRow>`
    SELECT EXISTS (
      SELECT 1 FROM pg_extension WHERE extname = 'pg_stat_statements'
    ) AS present
  `);
  if (isPresent(installed[0]?.present)) return;
  const available = await deps.sqlClient.query(sql<PresentRow>`
    SELECT EXISTS (
      SELECT 1 FROM pg_available_extensions WHERE name = 'pg_stat_statements'
    ) AS present
  `);
  if (!isPresent(available[0]?.present)) {
    deps.logger.info('pg_stat_statements extension is not available; skipping');
    return;
  }
  try {
    await deps.sqlClient.run(pgStatStatementsExtensionSql());
    deps.logger.info('enabled pg_stat_statements extension in public');
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    deps.logger.warn('failed to enable pg_stat_statements extension', {
      error: detail,
    });
  }
}
