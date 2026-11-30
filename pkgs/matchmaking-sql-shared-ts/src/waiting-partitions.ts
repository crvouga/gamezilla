import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';

export async function waitingPartitions(
  tx: SqlTx,
  groupSize: number | readonly number[]
): Promise<ReadonlySet<string>> {
  const sizes = typeof groupSize === 'number' ? [groupSize] : groupSize;
  if (sizes.length === 0) return new Set();
  const rows = await tx.query(sql<{ partition_signature: string }>`
    SELECT DISTINCT w.partition_signature
      FROM matchmaking_waiting AS w JOIN matchmaking_owners AS o ON o.id = w.owner_id
     WHERE w.group_size IN (${join(sizes)}) AND w.deleted_at IS NULL
       AND o.available = ${true} AND o.current_id = w.id`);
  return new Set(rows.map((row) => row.partition_signature));
}
