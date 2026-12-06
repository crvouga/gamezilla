// @sql-vendor-ok
import { appSchema } from '@libs/runtime-shared-ts/app-schema';
import {
  readPostgresCatalogForTables,
  reconcileLockSql,
} from '@pkgs/db-schema-postgres-shared-ts/catalog';
import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { reconcileEntityStorePostgres } from '@pkgs/entity-store-shared-ts/reconcile-postgres';
import { entityStoreSchema } from '@pkgs/entity-store-shared-ts/tables';
import { reconcileKvPostgres } from '@pkgs/kv-postgres-shared-ts/reconcile-postgres';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import { matchmakingSchema } from '@pkgs/matchmaking-sql-shared-ts/tables';
import { reconcileOutboxPostgres } from '@pkgs/outbox-shared-ts/reconcile';
import { outboxSchema } from '@pkgs/outbox-shared-ts/tables';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { raw } from '@pkgs/sql-root-shared-ts/sql';
import { reconcileSyncEnginePostgres } from '@pkgs/sync-engine-shared-ts/reconcile-sync-engine-postgres';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';

const ALL_DECLARED_TABLES = [
  ...Object.keys(syncEngineServerSchema._declared.tables),
  ...Object.keys(outboxSchema._declared.tables),
  ...Object.keys(matchmakingSchema._declared.tables),
  ...Object.keys(appSchema._declared.tables),
  ...Object.keys(entityStoreSchema._declared.tables),
  'kv',
];

type PreloadedCatalog = Awaited<
  ReturnType<typeof readPostgresCatalogForTables>
>;

export type DeclaredSchemaDeps = {
  readonly sqlClient: SqlClient;
  readonly dbScope: PostgresDbScope;
  readonly logger: Logger;
  readonly skipAdvisoryLock?: boolean;
  readonly skipIndexReconcile?: boolean;
};

type SchemaPass = {
  readonly sqlClient: SqlClient;
  readonly dbScope: PostgresDbScope;
  readonly logger: Logger;
  readonly alreadyInTransaction: boolean;
  readonly indexPhase: 'inline' | 'skip' | 'only';
  readonly preloadedCatalog?: PreloadedCatalog;
};

async function reconcileDeclaredSchemas(pass: SchemaPass): Promise<void> {
  const options = {
    dbScope: pass.dbScope,
    skipAdvisoryLock: true as const,
    alreadyInTransaction: pass.alreadyInTransaction,
    indexPhase: pass.indexPhase,
    skipStorageOptimizations: true,
    ...(pass.preloadedCatalog === undefined
      ? {}
      : { preloadedCatalog: pass.preloadedCatalog }),
  };
  pass.logger.info('reconciling sync-engine schema');
  await reconcileSyncEnginePostgres(pass.sqlClient, options);
  pass.logger.info('reconciling outbox schema');
  await reconcileOutboxPostgres(pass.sqlClient, options);
  await reconcilePostgresSchema(
    pass.sqlClient,
    matchmakingSchema,
    pass.dbScope,
    options
  );
  pass.logger.info('reconciling domain schema');
  await reconcilePostgresSchema(pass.sqlClient, appSchema, pass.dbScope, {
    skipAdvisoryLock: true,
    alreadyInTransaction: pass.alreadyInTransaction,
    indexPhase: pass.indexPhase,
    ...(pass.preloadedCatalog === undefined
      ? {}
      : { preloadedCatalog: pass.preloadedCatalog }),
  });
  pass.logger.info('domain schema reconciled');
  await reconcileKvPostgres(pass.sqlClient, pass.logger, options);
  await reconcileEntityStorePostgres(pass.sqlClient, options);
}

async function readAllDeclaredCatalog(
  sqlClient: SqlClient,
  dbScope: PostgresDbScope
): Promise<PreloadedCatalog> {
  return readPostgresCatalogForTables(
    { query: (q) => sqlClient.query(q), dbScope },
    ALL_DECLARED_TABLES
  );
}

async function reconcileSchemas(deps: DeclaredSchemaDeps): Promise<void> {
  const indexPhase = deps.skipIndexReconcile ? 'inline' : 'skip';
  const pass = {
    dbScope: deps.dbScope,
    logger: deps.logger,
    indexPhase,
  } as const;
  if (deps.skipAdvisoryLock) {
    const preloadedCatalog = await readAllDeclaredCatalog(
      deps.sqlClient,
      deps.dbScope
    );
    await reconcileDeclaredSchemas({
      ...pass,
      sqlClient: deps.sqlClient,
      alreadyInTransaction: false,
      preloadedCatalog,
    });
    return;
  }
  await deps.sqlClient.transaction(async (tx) => {
    await tx.run(raw("SET LOCAL lock_timeout = '0'"));
    deps.logger.info('acquiring reconcile advisory lock');
    await tx.run(reconcileLockSql());
    deps.logger.info('reconcile advisory lock acquired');
    await tx.run(raw("SET LOCAL lock_timeout = '5min'"));
    const preloadedCatalog = await readAllDeclaredCatalog(tx, deps.dbScope);
    await reconcileDeclaredSchemas({
      ...pass,
      sqlClient: tx,
      alreadyInTransaction: true,
      preloadedCatalog,
    });
  });
}

async function reconcileDeclaredIndexes(
  deps: DeclaredSchemaDeps
): Promise<void> {
  if (deps.skipIndexReconcile) return;
  const preloadedCatalog = await readAllDeclaredCatalog(
    deps.sqlClient,
    deps.dbScope
  );
  await reconcileDeclaredSchemas({
    sqlClient: deps.sqlClient,
    dbScope: deps.dbScope,
    logger: deps.logger,
    alreadyInTransaction: false,
    indexPhase: 'only',
    preloadedCatalog,
  });
  deps.logger.info('declared schema indexes reconciled');
}

export async function reconcileDeclaredPostgresSchemas(
  deps: DeclaredSchemaDeps
): Promise<void> {
  await reconcileSchemas(deps);
  await reconcileDeclaredIndexes(deps);
}
