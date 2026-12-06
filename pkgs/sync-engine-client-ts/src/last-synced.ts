import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { runSqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';
import {
  confirmSnapshot,
  confirmSnapshots,
} from '@pkgs/sync-engine-snapshots-client-ts/query-snapshots';

export async function stampScopeConfirmed(
  db: SqlTx,
  scopeHash: string,
  now: Date
): Promise<void> {
  await db.run(sql`
    UPDATE sync_engine_scope_meta
    SET last_active_at = ${now.toISOString()}
    WHERE scope_hash = ${scopeHash}
      AND deleted_at IS NULL
  `);
  await confirmSnapshot(db, scopeHash, now.toISOString());
}

export async function stampScopesConfirmed(
  db: SqlTx,
  scopeHashes: readonly string[],
  now: Date
): Promise<void> {
  if (scopeHashes.length === 0) return;
  const nowIso = now.toISOString();
  await runSqlChunks(scopeHashes, 900, async (chunk) => {
    await db.run(sql`
      UPDATE sync_engine_scope_meta
      SET last_active_at = ${nowIso}
      WHERE scope_hash IN (${join(chunk)})
        AND deleted_at IS NULL
    `);
  });
  await confirmSnapshots(db, scopeHashes, nowIso);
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

export async function seedLastSyncedAt(args: {
  readonly db: Pick<SqlClient, 'query'>;
  readonly known: () => number | null;
  readonly apply: (lastSyncedAtMs: number) => void;
}): Promise<void> {
  const stored = await readLastSyncedAtMs(args.db).catch(() => null);
  if (stored === null) return;
  const known = args.known();
  if (known !== null && known >= stored) return;
  args.apply(stored);
}
