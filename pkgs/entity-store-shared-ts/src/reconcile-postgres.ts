import type { ReconcilePostgresSchemaOptions } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';

import { entityStoreSchema } from './tables';

export type ReconcileEntityStorePostgresOptions = {
  readonly dbScope?: PostgresDbScope;
  readonly skipAdvisoryLock?: boolean;
  readonly alreadyInTransaction?: boolean;
  readonly indexPhase?: ReconcilePostgresSchemaOptions['indexPhase'];
  readonly preloadedCatalog?: ReconcilePostgresSchemaOptions['preloadedCatalog'];
};

export async function reconcileEntityStorePostgres(
  client: SqlClient,
  options?: ReconcileEntityStorePostgresOptions
): Promise<void> {
  const dbScope = options?.dbScope ?? createPostgresDbScope('public');
  await reconcilePostgresSchema(client, entityStoreSchema, dbScope, {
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
