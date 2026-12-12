import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

export const clientConfigFixture = defineTable({
  domain: 'client_config',
  name: 'client_config',
  columns: { value: 'json' },
});

export async function enableBilling(db: SqlClient): Promise<void> {
  const enabledAt = '2026-01-01T00:00:00.000Z';
  await db.run(sql`
    INSERT INTO client_config (id, value, created_at, updated_at, deleted_at)
    VALUES ('billing_enabled', 'true', ${enabledAt}, ${enabledAt}, NULL)
  `);
}
