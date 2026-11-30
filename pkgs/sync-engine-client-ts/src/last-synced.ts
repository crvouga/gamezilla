import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

export async function stampScopeConfirmed(
  db: Pick<SqlClient, 'run'>,
  scopeHash: string,
  now: Date
): Promise<void> {
  await db.run(sql`
    UPDATE sync_engine_scope_meta
    SET last_active_at = ${now.toISOString()}
    WHERE scope_hash = ${scopeHash}
      AND deleted_at IS NULL
  `);
}

export async function readLastSyncedAtMs(
  db: Pick<SqlClient, 'query'>
): Promise<number | null> {
  const rows = await db.query(sql<{ readonly at: string | null }>`
    SELECT MAX(last_active_at) AS at
    FROM sync_engine_scope_meta
    WHERE deleted_at IS NULL
  `);
  const at = rows[0]?.at ?? null;
  if (at === null) return null;
  const ms = Date.parse(at);
  return Number.isFinite(ms) ? ms : null;
}
