import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { STAGED_ORPHAN_TTL_MS } from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import { deleteStagedBlobs } from './staged-blobs';

const SQLITE_VARS = 500;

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
    const released: string[] = [];
    for (const { blob_id } of linked) {
      const [still] = await tx.query(sql<{ blob_id: string }>`
        SELECT blob_id FROM sync_engine_staged_mutation_blobs
        WHERE blob_id = ${blob_id} LIMIT 1
      `);
      if (still === undefined) released.push(blob_id);
    }
    await deleteStagedBlobs(tx, released);
  });
}

export async function releaseMutationBlobs(
  db: SqlClient,
  mutationIds: readonly string[]
): Promise<void> {
  for (let offset = 0; offset < mutationIds.length; offset += SQLITE_VARS)
    await releaseChunk(db, mutationIds.slice(offset, offset + SQLITE_VARS));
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
