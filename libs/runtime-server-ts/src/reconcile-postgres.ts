import { createHash } from 'node:crypto';
import { APP_QUERIES } from '@libs/runtime-shared-ts/app-queries';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { createPostgresPort } from '@pkgs/db-indexes-postgres-shared-ts/create-postgres-port';
import {
  MIGRATE_RECONCILE_CONFIG,
  resolveConfig,
} from '@pkgs/db-indexes-root-shared-ts/config';
import { KvImplPostgres } from '@pkgs/kv-postgres-shared-ts/impl-postgres';
import { applyKvStorageOptimizations } from '@pkgs/kv-postgres-shared-ts/postgres-storage-knobs';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import { installPostgresSqliteCompat } from '@pkgs/postgres-sqlite-compat-shared-ts/install';
import { ensurePostgresSchema } from '@pkgs/sql-client-postgres-shared-ts/ensure-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { extractWorkload } from '@pkgs/sync-engine-shared-ts/extract-workload';
import { APP_AUTH_PROVIDER } from './app-auth-provider';

import { grantObsRead } from './grant-obs-read';
import { reconcileIndexesWhenDue } from './index-reconcile-record';
import { reconcileDeclaredPostgresSchemas } from './reconcile-declared-schemas';
import { runMigrateIndexReconcile } from './run-migrate-index-reconcile';

export type ReconcilePostgresDeps = {
  sqlClient: SqlClient;
  logger: Logger;
  dbScope: PostgresDbScope;
  skipAdvisoryLock?: boolean;
  skipSqliteCompat?: boolean;
  skipIndexReconcile?: boolean;
  clock?: Clock;
};

export async function reconcileWorkloadIndexes(
  deps: ReconcilePostgresDeps
): Promise<void> {
  if (deps.skipIndexReconcile) return;
  if (deps.clock === undefined) {
    throw new Error(
      'reconcilePostgres: clock required when index reconcile is enabled'
    );
  }
  const migrateConfig = resolveConfig(MIGRATE_RECONCILE_CONFIG);
  const manifest = await extractWorkload(APP_QUERIES);
  const db = createPostgresPort(deps.sqlClient, { clock: deps.clock });
  await runMigrateIndexReconcile({
    manifest,
    db,
    clock: deps.clock,
    logger: deps.logger,
    deadlineMs: migrateConfig.defaultDeadlineMs,
  });
}

export async function reconcileWorkloadIndexesWhenDue(
  deps: ReconcilePostgresDeps
): Promise<'reconciled' | 'unchanged'> {
  const clock = deps.clock;
  if (clock === undefined) {
    throw new Error('reconcileWorkloadIndexesWhenDue: clock required');
  }
  const manifest = await extractWorkload(APP_QUERIES);
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(manifest))
    .digest('hex');
  const store = await KvImplPostgres.open({
    sqlClient: deps.sqlClient,
    logger: deps.logger,
    now: clock.now,
  });
  return reconcileIndexesWhenDue({
    store,
    fingerprint,
    nowMs: clock.now(),
    reconcile: () => reconcileWorkloadIndexes(deps),
  });
}

export async function reconcilePostgres(
  deps: ReconcilePostgresDeps
): Promise<void> {
  const skipIndexReconcile =
    deps.skipIndexReconcile ?? deps.skipAdvisoryLock ?? false;
  const resolved = { ...deps, skipIndexReconcile };
  await ensurePostgresSchema(resolved.sqlClient, resolved.dbScope);
  if (!resolved.skipSqliteCompat) {
    await installPostgresSqliteCompat({ sqlClient: resolved.sqlClient });
  }
  await reconcileDeclaredPostgresSchemas(resolved);
  await applyKvStorageOptimizations(resolved.sqlClient, resolved.logger, {
    allowTemporarilyUnavailableTable: true,
  });
  await APP_AUTH_PROVIDER.reconcilePostgres?.({
    sqlClient: resolved.sqlClient,
    dbScope: resolved.dbScope,
  });
  await grantObsRead(resolved.sqlClient, resolved.logger);
  await reconcileWorkloadIndexes(resolved);
}
