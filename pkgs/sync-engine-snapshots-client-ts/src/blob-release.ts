import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { querySqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';
import { STAGED_ORPHAN_TTL_MS } from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import { deleteStagedBlobs, idChunks } from './staged-blobs';

async function releaseChunk(
  db: SqlClient,
  mutationIds: readonly string[]
): Promise<void> {
  const ids = join(mutationIds.map((id) => sql`${id}`));
  const linked = await db.query(sql<{ blob_id: string }>`
    SELECT DISTINCT blob_id FROM sync_engine_staged_mutation_blobs
    WHERE mutation_id IN (${ids})
  `);
  if (linked.length === 0) return;
  await db.transaction(async (tx) => {
    await tx.run(sql`
      DELETE FROM sync_engine_staged_mutation_blobs
      WHERE mutation_id IN (${ids})
    `);
    const stillRows = await querySqlChunks(
      linked.map((row) => row.blob_id),
      200,
      (chunk) =>
        tx.query(sql<{ blob_id: string }>`
          SELECT DISTINCT blob_id FROM sync_engine_staged_mutation_blobs
          WHERE blob_id IN (${join(chunk)})
        `)
    );
    const stillReferenced = new Set(stillRows.map((row) => row.blob_id));
    const released = linked
      .filter(({ blob_id }) => !stillReferenced.has(blob_id))
      .map(({ blob_id }) => blob_id);
    await deleteStagedBlobs(tx, released);
  });
}

export async function releaseMutationBlobs(
  db: SqlClient,
  mutationIds: readonly string[]
): Promise<void> {
  for (const chunk of idChunks(mutationIds)) await releaseChunk(db, chunk);
}

export async function collectOrphanBlobs(
  db: SqlClient,
  nowMs: number
): Promise<void> {
  const cutoff = new Date(nowMs - STAGED_ORPHAN_TTL_MS).toISOString();
  const orphans = await db.query(sql<{ blob_id: string }>`
    SELECT b.blob_id FROM sync_engine_staged_blobs b
    WHERE b.created_at < ${cutoff}
      AND NOT EXISTS (
        SELECT 1 FROM sync_engine_staged_mutation_blobs l
        WHERE l.blob_id = b.blob_id
      )
    LIMIT 50
  `);
  if (orphans.length === 0) return;
  await db.transaction((tx) =>
    deleteStagedBlobs(
      tx,
      orphans.map((row) => row.blob_id)
    )
  );
}
