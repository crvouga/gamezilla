import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import {
  querySqlChunks,
  runSqlChunks,
} from '@pkgs/sql-root-shared-ts/sql-batches';

export const UPLOAD_INTERRUPTED = 'upload_interrupted';

const iso = (ms: number): string => new Date(ms).toISOString();

export async function markBlobInterrupted(
  db: Pick<SqlClient, 'run'>,
  blobId: string,
  nowMs: number
): Promise<void> {
  await db.run(sql`
    UPDATE sync_engine_staged_blobs
    SET error_code = ${UPLOAD_INTERRUPTED}, updated_at = ${iso(nowMs)}
    WHERE blob_id = ${blobId} AND state IN (${'pending'}, ${'ready'})
  `);
}

export async function markMutationBlobsInterrupted(
  db: Pick<SqlClient, 'query' | 'run'>,
  mutationIds: readonly string[],
  nowMs: number
): Promise<void> {
  const linked = await querySqlChunks(mutationIds, 200, (chunk) =>
    db.query(sql<{ blob_id: string }>`
      SELECT DISTINCT blob_id FROM sync_engine_staged_mutation_blobs
      WHERE mutation_id IN (${join(chunk.map((id) => sql`${id}`))})
    `)
  );
  const blobIds = [...new Set(linked.map((row) => row.blob_id))];
  const updatedAt = iso(nowMs);
  await runSqlChunks(blobIds, 200, async (chunk) => {
    await db.run(sql`
      UPDATE sync_engine_staged_blobs
      SET error_code = ${UPLOAD_INTERRUPTED}, updated_at = ${updatedAt}
      WHERE blob_id IN (${join(chunk)})
        AND state IN (${'pending'}, ${'ready'})
    `);
  });
}
