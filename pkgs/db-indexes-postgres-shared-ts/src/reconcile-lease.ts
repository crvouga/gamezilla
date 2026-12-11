import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { sql } from '@pkgs/sql-root-shared-ts/sql';

const LEASE_KEY = 'reconcile';

export const reconcileLeaseTable = defineTable({
  domain: 'db_indexes',
  name: 'db_indexes_reconcile_lease',
  columns: {
    owner: 'text',
    expires_at_ms: 'integer',
  },
});

export const reconcileLeaseSchema = registerTables([reconcileLeaseTable]);

export type LeaseStore = {
  readonly hold: (owner: string, ttlMs: number) => Promise<boolean>;
  readonly release: (owner: string) => Promise<void>;
};

export function createLeaseStore(
  client: SqlClient,
  dbScope: PostgresDbScope,
  clock: Clock
): LeaseStore {
  let ready: Promise<void> | null = null;
  const ensureTable = (): Promise<void> => {
    ready ??= reconcilePostgresSchema(client, reconcileLeaseSchema, dbScope);
    return ready;
  };
  return {
    async hold(owner, ttlMs) {
      assert.ok(owner.length > 0, 'lease owner required');
      assert.ok(Number.isInteger(ttlMs) && ttlMs > 0, 'lease ttl > 0');
      await ensureTable();
      const now = clock.now();
      const rows = await client.query(
        sql<{ owner: string }>`
          INSERT INTO db_indexes_reconcile_lease AS lease (id, owner, expires_at_ms)
          VALUES (${LEASE_KEY}, ${owner}, ${now + ttlMs})
          ON CONFLICT (id) DO UPDATE
            SET owner = EXCLUDED.owner, expires_at_ms = EXCLUDED.expires_at_ms
            WHERE lease.owner = EXCLUDED.owner OR lease.expires_at_ms < ${now}
          RETURNING owner
        `
      );
      return rows.length === 1 && rows[0]?.owner === owner;
    },
    async release(owner) {
      await ensureTable();
      await client.run(
        sql`DELETE FROM db_indexes_reconcile_lease WHERE id = ${LEASE_KEY} AND owner = ${owner}`
      );
    },
  };
}
