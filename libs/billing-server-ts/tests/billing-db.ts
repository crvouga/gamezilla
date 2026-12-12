import { ClientConfigKey } from '@libs/app-config-shared-ts/client-config-keys';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import { clientConfigFixture } from './client-config-fixture';

export async function openBillingDb(): Promise<SqlClient> {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  await reconcileSqliteSchema(
    db,
    registerTables([
      ...AUTH_TABLES,
      ...BILLING_TABLES,
      ...OUTBOX_TABLES,
      clientConfigFixture,
    ])
  );
  await reconcileSqliteSchema(db, syncEngineServerSchema);
  return db;
}

const SEEDED_AT = '2026-01-01T00:00:00.000Z';

export async function offerBilling(
  db: SqlClient,
  offered: boolean
): Promise<void> {
  await db.run(sql`
    INSERT INTO client_config (id, value, created_at, updated_at, deleted_at)
    VALUES (${ClientConfigKey.billingEnabled}, ${JSON.stringify(offered)},
      ${SEEDED_AT}, ${SEEDED_AT}, ${null})
    ON CONFLICT (id) DO UPDATE SET value = excluded.value
  `);
}

export type DbScope = {
  readonly open: () => Promise<SqlClient>;
  readonly closeAll: () => Promise<void>;
};

export function dbScope(): DbScope {
  const opened: SqlClient[] = [];
  return {
    open: async () => {
      const db = await openBillingDb();
      opened.push(db);
      return db;
    },
    closeAll: async () => {
      for (const db of opened.splice(0)) await db.disconnect();
    },
  };
}
