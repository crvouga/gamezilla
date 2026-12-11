// @io-wall-ok process random

import { appPostgresDbScope } from '@libs/db-shared-ts/scope';
import { reconcilePostgres } from '@libs/runtime-server-ts/reconcile-postgres';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { LOCAL_DATABASE_URL } from '@pkgs/postgres-local-shared-ts/ports';
import { createPgPool } from '@pkgs/sql-client-postgres-server-ts/connect';

export async function runLocalMigrate(
  databaseUrl: string = LOCAL_DATABASE_URL
): Promise<void> {
  process.stdout.write('[postgres] reconciling…\n');
  const dbScope = appPostgresDbScope();
  const logger = createLogger({
    name: 'postgres:migrate',
    now: wallClock.now,
  });
  const { pool, sqlClient } = createPgPool({
    connectionString: databaseUrl,
    dbScope,
    max: 1,
  });
  try {
    await reconcilePostgres({
      sqlClient,
      logger,
      dbScope,
      clock: wallClock,
      createId: () => crypto.randomUUID(),
    });
  } finally {
    await pool.end();
  }
  process.stdout.write('[postgres] reconcile complete\n');
}

if (import.meta.main) {
  await runLocalMigrate();
}
