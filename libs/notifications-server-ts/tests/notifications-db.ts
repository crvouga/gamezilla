import { NOTIFICATIONS_TABLES } from '@libs/notifications-shared-ts/tables';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';

export async function openNotificationsDb(): Promise<SqlClient> {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  await reconcileSqliteSchema(db, registerTables([...NOTIFICATIONS_TABLES]));
  await reconcileSqliteSchema(db, syncEngineServerSchema);
  return db;
}
