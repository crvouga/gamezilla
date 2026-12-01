import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';

export type OverdueOutboxWork = {
  readonly count: number;
  readonly oldestDueAtMs: number | null;
};

export async function readOverdueOutboxWork(
  tx: Pick<SqlTx, 'query'>,
  scope: { readonly consumerIds: readonly string[]; readonly nowMs: number }
): Promise<OverdueOutboxWork> {
  if (scope.consumerIds.length === 0) return { count: 0, oldestDueAtMs: null };
  const nowIso = new Date(scope.nowMs).toISOString();
  const rows = await tx.query(sql<{
    overdue: number | string;
    oldest: string | null;
  }>`
    SELECT COUNT(*) AS overdue,
           MIN(COALESCE(e.available_at, e.created_at)) AS oldest
      FROM outbox_deliveries d
      JOIN outbox_events e ON e.id = d.event_id
     WHERE d.consumer_id IN (${join(scope.consumerIds)})
       AND d.processed_at IS NULL
       AND d.deleted_at IS NULL
       AND e.deleted_at IS NULL
       AND COALESCE(e.available_at, e.created_at) <= ${nowIso}
  `);
  const row = rows[0];
  const oldest = row?.oldest ?? null;
  return {
    count: Number(row?.overdue ?? 0),
    oldestDueAtMs: oldest === null ? null : new Date(oldest).getTime(),
  };
}
