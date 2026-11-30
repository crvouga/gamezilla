import { appPostgresDbScope } from '@libs/db-shared-ts/scope';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { Pool } from '@pkgs/sql-client-postgres-shared-ts/pg-types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { reconcilePostgres } from './reconcile-postgres';

export const HARNESS_MIGRATE_SOURCE_DIR = 'libs/runtime-server-ts/src';

export const HARNESS_MOCKINGBIRD_POSTGRES_DATABASE_URL =
  'postgresql://mockingbird-postgres/harness';

export async function migrateHarnessPostgres(args: {
  readonly sqlClient: SqlClient;
  readonly pool: Pool;
  readonly now: () => number;
}): Promise<void> {
  const logger = createLogger({
    name: 'harness:migrate-postgres',
    level: 'silent',
    now: args.now,
  });
  const dbScope = appPostgresDbScope();
  await reconcilePostgres({
    sqlClient: args.sqlClient,
    logger,
    dbScope,
    skipAdvisoryLock: true,
    skipSqliteCompat: true,
  });
  void args.pool;
}
