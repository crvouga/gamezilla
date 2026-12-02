import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { BlobStore } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import {
  PRUNE_BLOB_BATCH,
  SETTLED_BLOB_RETENTION_MS,
} from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import { deleteBlobRecords, isoOf } from './blob-records';

export type PruneBlobsDeps = {
  readonly db: SqlClient;
  readonly store: BlobStore;
  readonly now: () => number;
  readonly retentionMs?: number;
};

export async function pruneBlobs(deps: PruneBlobsDeps): Promise<number> {
  const nowIso = isoOf(deps.now());
  const cutoff = isoOf(
    deps.now() - (deps.retentionMs ?? SETTLED_BLOB_RETENTION_MS)
  );
  const due = await deps.db.query(sql<{ blob_id: string }>`
    SELECT b.blob_id FROM sync_engine_blobs b
    WHERE (
      NOT EXISTS (SELECT 1 FROM sync_engine_blob_refs r WHERE r.blob_id = b.blob_id)
      AND b.expires_at <= ${nowIso}
    ) OR (
      EXISTS (SELECT 1 FROM sync_engine_blob_refs r WHERE r.blob_id = b.blob_id)
      AND NOT EXISTS (
        SELECT 1 FROM sync_engine_blob_refs r
        JOIN sync_engine_operations o ON o.mutation_id = r.mutation_id
        WHERE r.blob_id = b.blob_id
          AND (
            o.status NOT IN (${'succeeded'}, ${'rejected'}, ${'needs_action'})
            OR o.completed_at IS NULL
            OR o.completed_at > ${cutoff}
          )
      )
    )
    ORDER BY b.expires_at ASC
    LIMIT ${PRUNE_BLOB_BATCH}
  `);
  let pruned = 0;
  for (const row of due) {
    try {
      await deps.store.delete(row.blob_id);
    } catch {
      continue;
    }
    await deleteBlobRecords(deps.db, row.blob_id);
    pruned += 1;
  }
  return pruned;
}
