import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

export type BlobRecord = {
  readonly blob_id: string;
  readonly actor_id: string;
  readonly size: number | string;
  readonly content_type: string;
  readonly sha256: string;
  readonly state: 'uploading' | 'ready';
  readonly expires_at: string;
};

export type BlobDb = Pick<SqlClient, 'query' | 'run'>;

export const isoOf = (ms: number): string => new Date(ms).toISOString();

export async function readBlobRecord(
  db: Pick<SqlClient, 'query'>,
  blobId: string
): Promise<BlobRecord | undefined> {
  const [row] = await db.query(sql<BlobRecord>`
    SELECT blob_id, actor_id, size, content_type, sha256, state, expires_at
    FROM sync_engine_blobs WHERE blob_id = ${blobId}
  `);
  return row;
}

export type ReceivedChunk = {
  readonly index: number;
  readonly size: number;
  readonly sha256: string;
};

export async function receivedChunks(
  db: Pick<SqlClient, 'query'>,
  blobId: string
): Promise<readonly ReceivedChunk[]> {
  const rows = await db.query(sql<{
    chunk_index: number | string;
    size: number | string;
    sha256: string;
  }>`
    SELECT chunk_index, size, sha256 FROM sync_engine_blob_chunks
    WHERE blob_id = ${blobId} ORDER BY chunk_index ASC
  `);
  return rows.map((row) => ({
    index: Number(row.chunk_index),
    size: Number(row.size),
    sha256: row.sha256,
  }));
}

export async function deleteBlobRecords(
  db: Pick<SqlClient, 'run'>,
  blobId: string
): Promise<void> {
  await db.run(
    sql`DELETE FROM sync_engine_blob_chunks WHERE blob_id = ${blobId}`
  );
  await db.run(
    sql`DELETE FROM sync_engine_blob_refs WHERE blob_id = ${blobId}`
  );
  await db.run(sql`DELETE FROM sync_engine_blobs WHERE blob_id = ${blobId}`);
}
