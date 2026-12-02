import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';

export const UPLOAD_INTERRUPTED = 'upload_interrupted';

const SQLITE_VARS = 500;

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
  for (let offset = 0; offset < mutationIds.length; offset += SQLITE_VARS) {
    const ids = join(
      mutationIds.slice(offset, offset + SQLITE_VARS).map((id) => sql`${id}`)
    );
    const linked = await db.query(sql<{ blob_id: string }>`
      SELECT DISTINCT blob_id FROM sync_engine_staged_mutation_blobs
      WHERE mutation_id IN (${ids})
    `);
    for (const { blob_id } of linked)
      await markBlobInterrupted(db, blob_id, nowMs);
  }
}
