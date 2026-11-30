import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

import { entityStoreSchema } from './tables';

export async function reconcileEntityStoreSqlite(
  client: SqlClient
): Promise<void> {
  await reconcileSqliteSchema(client, entityStoreSchema, {
    ownership: 'declared-only',
  });
}
