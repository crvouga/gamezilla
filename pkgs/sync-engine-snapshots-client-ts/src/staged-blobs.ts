import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import {
  base64ToBytes,
  bytesToBase64,
} from '@pkgs/sync-engine-results-shared-ts/blob-bytes';
import type { BlobRef } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import type { BlobRefusalCode } from '@pkgs/sync-engine-shared-ts/failures';

const SQLITE_VARS = 500;

export function idChunks(
  ids: readonly string[]
): readonly (readonly string[])[] {
  return Array.from({ length: Math.ceil(ids.length / SQLITE_VARS) }, (_, n) =>
    ids.slice(n * SQLITE_VARS, (n + 1) * SQLITE_VARS)
  );
}

export type StagedBlobState = 'staging' | 'pending' | 'ready' | 'failed';

export type StagedBlobRow = {
  readonly blob_id: string;
  readonly content_type: string;
  readonly size: number;
  readonly sha256: string;
  readonly chunk_count: number;
  readonly uploaded_bytes: number;
  readonly state: StagedBlobState;
  readonly error_code: string | null;
  readonly created_at: string;
};

const iso = (ms: number): string => new Date(ms).toISOString();

export function refOf(row: StagedBlobRow): BlobRef {
  return {
    id: row.blob_id,
    size: Number(row.size),
    contentType: row.content_type,
    sha256: row.sha256,
  };
}

export async function openStagedBlob(
  tx: SqlTx,
  blobId: string,
  contentType: string,
  nowMs: number
): Promise<void> {
  const at = iso(nowMs);
  await tx.run(sql`
    INSERT INTO sync_engine_staged_blobs (
      id, blob_id, content_type, size, sha256, chunk_count, uploaded_bytes,
      state, error_code, created_at, updated_at, deleted_at
    ) VALUES (
      ${blobId}, ${blobId}, ${contentType}, ${0}, ${''}, ${0}, ${0},
      ${'staging'}, ${null}, ${at}, ${at}, ${null}
    )
  `);
}

export type StagedChunk = {
  readonly blobId: string;
  readonly index: number;
  readonly bytes: Uint8Array;
};

export async function stageChunk(
  tx: SqlTx,
  chunk: StagedChunk,
  nowMs: number
): Promise<void> {
  const { blobId, index, bytes } = chunk;
  const at = iso(nowMs);
  await tx.run(sql`
    INSERT INTO sync_engine_staged_blob_chunks (
      id, blob_id, chunk_index, data, uploaded, created_at, updated_at,
      deleted_at
    ) VALUES (
      ${`${blobId}:${String(index)}`}, ${blobId}, ${index},
      ${bytesToBase64(bytes)}, ${0}, ${at}, ${at}, ${null}
    )
  `);
}

export async function sealStagedBlob(
  tx: SqlTx,
  ref: BlobRef,
  chunkCount: number,
  nowMs: number
): Promise<void> {
  await tx.run(sql`
    UPDATE sync_engine_staged_blobs
    SET size = ${ref.size}, sha256 = ${ref.sha256},
      chunk_count = ${chunkCount}, state = ${'pending'},
      updated_at = ${iso(nowMs)}
    WHERE blob_id = ${ref.id}
  `);
}

export async function readStagedBlob(
  db: Pick<SqlClient, 'query'>,
  blobId: string
): Promise<StagedBlobRow | undefined> {
  const [row] = await db.query(sql<StagedBlobRow>`
    SELECT blob_id, content_type, size, sha256, chunk_count, uploaded_bytes,
      state, error_code, created_at
    FROM sync_engine_staged_blobs WHERE blob_id = ${blobId}
  `);
  return row;
}

export async function stagedBytes(
  db: Pick<SqlClient, 'query'>
): Promise<number> {
  const [row] = await db.query(sql<{ total: number | string }>`
    SELECT COALESCE(SUM(size), 0) AS total FROM sync_engine_staged_blobs
    WHERE state <> ${'failed'}
  `);
  return Number(row?.total ?? 0);
}

export async function readStagedChunk(
  db: Pick<SqlClient, 'query'>,
  blobId: string,
  index: number
): Promise<Uint8Array | null> {
  const [row] = await db.query(sql<{ data: string }>`
    SELECT data FROM sync_engine_staged_blob_chunks
    WHERE blob_id = ${blobId} AND chunk_index = ${index}
  `);
  return row === undefined ? null : base64ToBytes(row.data);
}

export async function unsentChunkIndexes(
  db: Pick<SqlClient, 'query'>,
  blobId: string
): Promise<readonly number[]> {
  const rows = await db.query(sql<{ chunk_index: number }>`
    SELECT chunk_index FROM sync_engine_staged_blob_chunks
    WHERE blob_id = ${blobId} AND uploaded = ${0}
    ORDER BY chunk_index ASC
  `);
  return rows.map((row) => Number(row.chunk_index));
}

export type SentChunk = {
  readonly blobId: string;
  readonly index: number;
  readonly length: number;
};

export async function markChunkSent(
  db: Pick<SqlClient, 'run'>,
  chunk: SentChunk,
  nowMs: number
): Promise<void> {
  const { blobId, index, length } = chunk;
  await db.run(sql`
    UPDATE sync_engine_staged_blob_chunks
    SET uploaded = ${1}, updated_at = ${iso(nowMs)}
    WHERE blob_id = ${blobId} AND chunk_index = ${index} AND uploaded = ${0}
  `);
  await db.run(sql`
    UPDATE sync_engine_staged_blobs
    SET uploaded_bytes = uploaded_bytes + ${length}, error_code = ${null},
      updated_at = ${iso(nowMs)}
    WHERE blob_id = ${blobId}
  `);
}

export type ServerProgress = {
  readonly received: readonly number[];
  readonly uploadedBytes: number;
};

export async function resetSentChunks(
  tx: SqlTx,
  blobId: string,
  progress: ServerProgress,
  nowMs: number
): Promise<void> {
  const { received, uploadedBytes } = progress;
  const at = iso(nowMs);
  await tx.run(sql`
    UPDATE sync_engine_staged_blob_chunks SET uploaded = ${0}, updated_at = ${at}
    WHERE blob_id = ${blobId}
  `);
  if (received.length > 0)
    await tx.run(sql`
      UPDATE sync_engine_staged_blob_chunks SET uploaded = ${1}
      WHERE blob_id = ${blobId}
        AND chunk_index IN (${join(received.map((index) => sql`${index}`))})
    `);
  await tx.run(sql`
    UPDATE sync_engine_staged_blobs
    SET uploaded_bytes = ${uploadedBytes}, updated_at = ${at}
    WHERE blob_id = ${blobId}
  `);
}

export async function markStagedReady(
  tx: SqlTx,
  blobId: string,
  nowMs: number
): Promise<void> {
  await tx.run(sql`
    UPDATE sync_engine_staged_blobs
    SET state = ${'ready'}, uploaded_bytes = size, error_code = ${null},
      updated_at = ${iso(nowMs)}
    WHERE blob_id = ${blobId}
  `);
}

export async function markStagedFailed(
  db: Pick<SqlClient, 'run'>,
  blobId: string,
  code: BlobRefusalCode,
  nowMs: number
): Promise<void> {
  await db.run(sql`
    UPDATE sync_engine_staged_blobs
    SET state = ${'failed'}, error_code = ${code}, updated_at = ${iso(nowMs)}
    WHERE blob_id = ${blobId}
  `);
}

export async function deleteStagedBlobs(
  tx: SqlTx,
  blobIds: readonly string[]
): Promise<void> {
  if (blobIds.length === 0) return;
  const ids = join(blobIds.map((id) => sql`${id}`));
  await tx.run(
    sql`DELETE FROM sync_engine_staged_blob_chunks WHERE blob_id IN (${ids})`
  );
  await tx.run(
    sql`DELETE FROM sync_engine_staged_blobs WHERE blob_id IN (${ids})`
  );
}
