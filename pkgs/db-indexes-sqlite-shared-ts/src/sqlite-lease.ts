import type { Database } from 'bun:sqlite';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { emitSqliteCreateStatements } from '@pkgs/db-schema-sqlite-shared-ts/emit-sqlite-create';

const LEASE_KEY = 'reconcile';

const LEASE_SCHEMA = registerTables([
  defineTable({
    domain: 'autoidx',
    name: 'autoidx_lease',
    columns: { owner: 'text', expires_at_ms: 'integer' },
  }),
]);

export type SqliteLease = {
  readonly hold: (owner: string, ttlMs: number) => Promise<boolean>;
  readonly release: (owner: string) => Promise<void>;
};

export function createSqliteLease(db: Database, clock: Clock): SqliteLease {
  let ready = false;
  const ensureTable = (): void => {
    if (ready) return;
    for (const stmt of emitSqliteCreateStatements(LEASE_SCHEMA)) db.run(stmt);
    ready = true;
  };
  return {
    async hold(owner, ttlMs) {
      assert.ok(owner.length > 0, 'lease owner required');
      assert.ok(Number.isInteger(ttlMs) && ttlMs > 0, 'lease ttl > 0');
      ensureTable();
      const now = clock.now();
      const row = db
        .query<{ owner: string }, [string, string, number, number]>(
          `INSERT INTO autoidx_lease (id, owner, expires_at_ms)
           VALUES (?1, ?2, ?3)
           ON CONFLICT (id) DO UPDATE
             SET owner = excluded.owner, expires_at_ms = excluded.expires_at_ms
             WHERE autoidx_lease.owner = excluded.owner
               OR autoidx_lease.expires_at_ms < ?4
           RETURNING owner`
        )
        .get(LEASE_KEY, owner, now + ttlMs, now);
      return row?.owner === owner;
    },
    async release(owner) {
      ensureTable();
      db.query('DELETE FROM autoidx_lease WHERE id = ?1 AND owner = ?2').run(
        LEASE_KEY,
        owner
      );
    },
  };
}
