import { createHash } from 'node:crypto';
import { appSchema } from '@libs/runtime-shared-ts/app-schema';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { createPostgresPort } from '@pkgs/db-indexes-postgres-shared-ts/create-postgres-port';
import {
  isConcurrentlyUnsupportedError,
  renderDropRetiredDeclaredIndexSql,
} from '@pkgs/db-indexes-postgres-shared-ts/render-ddl';
import {
  MIGRATE_RECONCILE_CONFIG,
  resolveConfig,
} from '@pkgs/db-indexes-root-shared-ts/config';
import type { WorkloadManifest } from '@pkgs/db-indexes-root-shared-ts/types';
import { entityStoreSchema } from '@pkgs/entity-store-shared-ts/tables';
import { KvImplPostgres } from '@pkgs/kv-postgres-shared-ts/impl-postgres';
import { applyKvStorageOptimizations } from '@pkgs/kv-postgres-shared-ts/postgres-storage-knobs';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import { matchmakingSchema } from '@pkgs/matchmaking-sql-shared-ts/tables';
import { outboxSchema } from '@pkgs/outbox-shared-ts/tables';
import { installPostgresSqliteCompat } from '@pkgs/postgres-sqlite-compat-shared-ts/install';
import { ensurePostgresSchema } from '@pkgs/sql-client-postgres-shared-ts/ensure-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { raw } from '@pkgs/sql-root-shared-ts/sql';
import { mapSqlPerTable } from '@pkgs/sql-root-shared-ts/sql-batches';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { APP_AUTH_PROVIDER } from './app-auth-provider';
import { extractAppWorkload } from './app-workload';
import { ensurePgStatStatements } from './ensure-pg-stat-statements';
import { grantObsRead } from './grant-obs-read';
import {
  indexReconcileFingerprint,
  reconcileIndexesWhenDue,
} from './index-reconcile-record';
import { reconcileDeclaredPostgresSchemas } from './reconcile-declared-schemas';
import { releaseKvKey } from './release-kv-keys';
import { runMigrateIndexReconcile } from './run-migrate-index-reconcile';

const SCHEMA_RECONCILE_KEY = releaseKvKey('release/schema-reconcile');
const SCHEMA_FINGERPRINT_FIELD = releaseKvKey('release/schema-fingerprint');
const SCHEMA_MODE_FIELD = releaseKvKey('release/schema-mode');

export const RETIRED_DECLARED_INDEX_NAMES: readonly string[] = [
  'ix_entity_store_4f779b6968bfb79a',
  'ix_chess_puzzles_9f3005d7dd0f5330',
  'ix_chess_puzzles_54b92e9729410f06',
  'ix_chess_puzzles_dbcdeb483a16a5cb',
  'ix_chess_puzzle_rating_events_723d68c097ebab5d',
  'ix_chess_puzzle_rating_events_e3b29be5aaf3aa7b',
  'ix_puzzle_content_attempts_4ca3c5249b5e6fb0',
  'ix_puzzle_content_attempts_3f1db67dced56130',
  'ix_puzzle_content_completions_7e85c28d249a6ae6',
  'ix_puzzle_content_documents_297980560a208fce',
  'ix_puzzle_content_drafts_5a2e211fc6698789',
  'ix_puzzle_content_drafts_ee196d4854abcb4c',
  'ix_puzzle_content_positions_c63a0984f03f1576',
  'ix_puzzle_content_publications_905e0a0b98a5810a',
  'ix_puzzle_content_revisions_063b8045e3f78df3',
  'ix_puzzle_content_pack_items_5a29b1c89fca2a32',
  'ix_outbox_events_989100b1fc57d2d4',
  'ix_spaces_2a0b801ef4289506',
  'ix_spaces_27e6be4391f8791e',
  'ix_spaces_42a6a05a1feba582',
  'ix_sync_engine_observability_events_38c238269af4cb51',
];

export type ReconcilePostgresDeps = {
  sqlClient: SqlClient;
  logger: Logger;
  dbScope: PostgresDbScope;
  skipAdvisoryLock?: boolean;
  skipSqliteCompat?: boolean;
  skipIndexReconcile?: boolean;
  clock?: Clock;
  createId?: CreateId;
};

function schemaReconcileFingerprint(deps: ReconcilePostgresDeps): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        version: 'v2',
        schema: deps.dbScope.schema,
        skipSqliteCompat: Boolean(deps.skipSqliteCompat),
        retiredIndexes: RETIRED_DECLARED_INDEX_NAMES,
        app: appSchema.snapshot(),
        syncEngine: syncEngineServerSchema.snapshot(),
        outbox: outboxSchema.snapshot(),
        matchmaking: matchmakingSchema.snapshot(),
        entityStore: entityStoreSchema.snapshot(),
      })
    )
    .digest('hex');
}

async function retireDeclaredObsoleteIndexes(
  sqlClient: SqlClient,
  logger: Logger
): Promise<void> {
  await mapSqlPerTable(RETIRED_DECLARED_INDEX_NAMES, async (name) => {
    try {
      await sqlClient.run(raw(renderDropRetiredDeclaredIndexSql(name, true)));
    } catch (err) {
      if (!isConcurrentlyUnsupportedError(err)) throw err;
      await sqlClient.run(raw(renderDropRetiredDeclaredIndexSql(name, false)));
    }
    logger.info('retired obsolete declared index', { index: name });
  });
}

async function shouldSkipFullReconcile(
  deps: ReconcilePostgresDeps,
  fingerprint: string
): Promise<{ readonly skip: boolean; readonly kv: KvImplPostgres | null }> {
  if (deps.skipAdvisoryLock) return { skip: false, kv: null };
  const kv = await KvImplPostgres.open({
    sqlClient: deps.sqlClient,
    logger: deps.logger,
    now: deps.clock?.now ?? (() => 0),
    skipReconcileIfPresent: true,
  });
  const stored = await kv.get(SCHEMA_RECONCILE_KEY);
  const recordedFp = stored?.[SCHEMA_FINGERPRINT_FIELD];
  const recordedMode = stored?.[SCHEMA_MODE_FIELD];
  const skip =
    recordedFp === fingerprint &&
    (recordedMode === 'full' || deps.skipIndexReconcile === true);
  return { skip, kv };
}

export async function reconcileWorkloadIndexes(
  deps: ReconcilePostgresDeps,
  workload?: WorkloadManifest
): Promise<void> {
  if (deps.skipIndexReconcile) return;
  if (deps.clock === undefined || deps.createId === undefined) {
    throw new Error(
      'reconcilePostgres: clock and createId required when index reconcile is enabled'
    );
  }
  const migrateConfig = resolveConfig(MIGRATE_RECONCILE_CONFIG);
  const manifest = workload ?? (await extractAppWorkload());
  const db = createPostgresPort(deps.sqlClient, {
    clock: deps.clock,
    dbScope: deps.dbScope,
  });
  await runMigrateIndexReconcile({
    manifest,
    db,
    clock: deps.clock,
    logger: deps.logger,
    leaseOwner: `migrate-${deps.createId()}`,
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
  const manifest = await extractAppWorkload();
  const fingerprint = indexReconcileFingerprint(
    manifest,
    schemaReconcileFingerprint(deps)
  );
  const store = await KvImplPostgres.open({
    sqlClient: deps.sqlClient,
    logger: deps.logger,
    now: clock.now,
    skipReconcileIfPresent: true,
  });
  return reconcileIndexesWhenDue({
    store,
    fingerprint,
    nowMs: clock.now(),
    reconcile: () => reconcileWorkloadIndexes(deps, manifest),
  });
}

export async function reconcilePostgres(
  deps: ReconcilePostgresDeps
): Promise<void> {
  const skipIndexReconcile =
    deps.skipIndexReconcile ?? deps.skipAdvisoryLock ?? false;
  const resolved = { ...deps, skipIndexReconcile };
  await ensurePostgresSchema(resolved.sqlClient, resolved.dbScope);
  const fingerprint = schemaReconcileFingerprint(resolved);
  const check = await shouldSkipFullReconcile(resolved, fingerprint);
  if (check.skip) {
    resolved.logger.info('postgres schema fingerprint unchanged; skipping DDL');
    await reconcileWorkloadIndexes(resolved);
    return;
  }
  if (!resolved.skipSqliteCompat) {
    await installPostgresSqliteCompat({ sqlClient: resolved.sqlClient });
  }
  await reconcileDeclaredPostgresSchemas(resolved);
  await retireDeclaredObsoleteIndexes(resolved.sqlClient, resolved.logger);
  await applyKvStorageOptimizations(resolved.sqlClient, resolved.logger, {
    allowTemporarilyUnavailableTable: true,
  });
  await APP_AUTH_PROVIDER.reconcilePostgres?.({
    sqlClient: resolved.sqlClient,
    dbScope: resolved.dbScope,
  });
  await ensurePgStatStatements(resolved);
  await grantObsRead(resolved.sqlClient, resolved.logger);
  if (check.kv !== null) {
    await check.kv.put(SCHEMA_RECONCILE_KEY, {
      [SCHEMA_FINGERPRINT_FIELD]: fingerprint,
      [SCHEMA_MODE_FIELD]: resolved.skipIndexReconcile ? 'schema' : 'full',
    });
  }
  await reconcileWorkloadIndexes(resolved);
}
