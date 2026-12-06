import type { ReconcilePostgresSchemaOptions } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';

import { outboxSchema } from './tables';

export async function reconcileOutbox(sqlClient: SqlClient): Promise<void> {
  await reconcileSqliteSchema(sqlClient, outboxSchema);
}

export type ReconcileOutboxPostgresOptions = {
  readonly dbScope?: PostgresDbScope;
  readonly skipAdvisoryLock?: boolean;
  readonly alreadyInTransaction?: boolean;
  readonly indexPhase?: ReconcilePostgresSchemaOptions['indexPhase'];
  readonly preloadedCatalog?: ReconcilePostgresSchemaOptions['preloadedCatalog'];
};

export async function reconcileOutboxPostgres(
  client: SqlClient,
  options?: ReconcileOutboxPostgresOptions
): Promise<void> {
  const dbScope = options?.dbScope ?? createPostgresDbScope('public');
  await reconcilePostgresSchema(client, outboxSchema, dbScope, {
    skipAdvisoryLock: options?.skipAdvisoryLock ?? true,
    alreadyInTransaction: options?.alreadyInTransaction ?? true,
    ...(options?.indexPhase !== undefined
      ? { indexPhase: options.indexPhase }
      : {}),
    ...(options?.preloadedCatalog !== undefined
      ? { preloadedCatalog: options.preloadedCatalog }
      : {}),
  });
}
