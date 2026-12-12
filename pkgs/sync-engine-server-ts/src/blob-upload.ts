import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  sha256BytesHex,
  treeDigestHex,
} from '@pkgs/sync-engine-results-shared-ts/blob-bytes';
import type { BlobStore } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import {
  CONTENT_TYPE_PATTERN,
  isBlobRef,
} from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import type {
  BlobChunkUpload,
  BlobDeclaration,
  BlobUploadStatus,
} from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import {
  chunkCountOf,
  chunkLengthOf,
  MAX_ACTOR_BLOB_BYTES,
  MAX_ACTOR_BLOBS,
  MAX_BLOB_BYTES,
  UNREFERENCED_BLOB_TTL_MS,
} from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import { BlobRefusedError } from '@pkgs/sync-engine-shared-ts/failures';
import {
  deleteBlobRecords,
  isoOf,
  type ReceivedChunk,
  readBlobRecord,
  receivedChunks,
} from './blob-records';

export type BlobServiceDeps = {
  readonly db: SqlClient;
  readonly store: BlobStore;
  readonly now: () => number;
  readonly createId: () => string;
};

function assertDeclaration(id: string, declaration: BlobDeclaration): void {
  if (isBlobRef({ id, ...declaration })) return;
  if (declaration.size > MAX_BLOB_BYTES)
    throw new BlobRefusedError('blob_too_large');
  throw new BlobRefusedError(
    CONTENT_TYPE_PATTERN.test(declaration.contentType)
      ? 'blob_conflict'
      : 'blob_type'
  );
}

function assertChunk(chunk: BlobChunkUpload): void {
  assertDeclaration(chunk.id, chunk.declaration);
  const { size } = chunk.declaration;
  if (
    !Number.isInteger(chunk.index) ||
    chunk.index < 0 ||
    chunk.index >= chunkCountOf(size) ||
    chunk.bytes.byteLength !== chunkLengthOf(size, chunk.index)
  )
    throw new BlobRefusedError('blob_conflict');
  if (sha256BytesHex(chunk.bytes) !== chunk.sha256)
    throw new BlobRefusedError('blob_corrupt');
}

async function declareBlob(
  deps: BlobServiceDeps,
  actorId: string,
  chunk: BlobChunkUpload
): Promise<'ready' | 'uploading'> {
  return deps.db.transaction(async (tx) => {
    const existing = await readBlobRecord(tx, chunk.id);
    const { size, contentType, sha256 } = chunk.declaration;
    if (existing !== undefined) {
      if (existing.actor_id !== actorId)
        throw new BlobRefusedError('blob_missing');
      if (
        Number(existing.size) !== size ||
        existing.content_type !== contentType ||
        existing.sha256 !== sha256
      )
        throw new BlobRefusedError('blob_conflict');
      return existing.state;
    }
    const [usage] = await tx.query(sql<{
      blobs: number | string;
      bytes: number | string;
    }>`
      SELECT COUNT(*) AS blobs, COALESCE(SUM(size), 0) AS bytes
      FROM sync_engine_blobs WHERE actor_id = ${actorId}
    `);
    if (
      Number(usage?.blobs ?? 0) >= MAX_ACTOR_BLOBS ||
      Number(usage?.bytes ?? 0) + size > MAX_ACTOR_BLOB_BYTES
    )
      throw new BlobRefusedError('blob_quota');
    const at = isoOf(deps.now());
    await tx.run(sql`
      INSERT INTO sync_engine_blobs (
        id, blob_id, actor_id, size, content_type, sha256, state,
        received_bytes, expires_at, ready_at, created_at, updated_at, deleted_at
      ) VALUES (
        ${deps.createId()}, ${chunk.id}, ${actorId}, ${size}, ${contentType},
        ${sha256}, ${'uploading'}, ${0},
        ${isoOf(deps.now() + UNREFERENCED_BLOB_TTL_MS)}, ${null},
        ${at}, ${at}, ${null}
      )
      ON CONFLICT (blob_id) DO NOTHING
    `);
    const owned = await readBlobRecord(tx, chunk.id);
    if (owned === undefined || owned.actor_id !== actorId)
      throw new BlobRefusedError('blob_missing');
    return owned.state;
  });
}

export async function storeBlobChunk(
  deps: BlobServiceDeps,
  actorId: string,
  chunk: BlobChunkUpload
): Promise<void> {
  assertChunk(chunk);
  const state = await declareBlob(deps, actorId, chunk);
  if (state === 'ready') return;
  const known = (await receivedChunks(deps.db, chunk.id)).find(
    (entry) => entry.index === chunk.index
  );
  if (known !== undefined) {
    if (known.sha256 !== chunk.sha256)
      throw new BlobRefusedError('blob_conflict');
    return;
  }
  await deps.store.putChunk(chunk.id, chunk.index, chunk.bytes);
  const at = isoOf(deps.now());
  await deps.db.run(sql`
    INSERT INTO sync_engine_blob_chunks (
      id, blob_id, chunk_index, size, sha256, created_at, updated_at, deleted_at
    ) VALUES (
      ${deps.createId()}, ${chunk.id}, ${chunk.index}, ${chunk.bytes.byteLength},
      ${chunk.sha256}, ${at}, ${at}, ${null}
    )
    ON CONFLICT (blob_id, chunk_index) DO NOTHING
  `);
  await deps.db.run(sql`
    UPDATE sync_engine_blobs
    SET expires_at = ${isoOf(deps.now() + UNREFERENCED_BLOB_TTL_MS)}, updated_at = ${at}
    WHERE blob_id = ${chunk.id} AND state = ${'uploading'}
      AND actor_id = ${actorId}
  `);
}

export async function blobUploadStatus(
  deps: BlobServiceDeps,
  actorId: string,
  blobId: string
): Promise<BlobUploadStatus> {
  const record = await readBlobRecord(deps.db, blobId);
  if (record === undefined || record.actor_id !== actorId)
    return { state: 'unknown', received: [] };
  const chunks = await receivedChunks(deps.db, blobId);
  return { state: record.state, received: chunks.map((entry) => entry.index) };
}

async function discardBlob(
  deps: BlobServiceDeps,
  blobId: string
): Promise<void> {
  await deps.store.delete(blobId);
  await deleteBlobRecords(deps.db, blobId);
}

function treeVerdict(
  record: { readonly size: number | string; readonly sha256: string },
  received: readonly ReceivedChunk[]
): 'incomplete' | 'corrupt' | 'ok' {
  const size = Number(record.size);
  if (received.length !== chunkCountOf(size)) return 'incomplete';
  if (received.some((chunk, index) => chunk.index !== index))
    return 'incomplete';
  const sum = received.reduce((total, chunk) => total + chunk.size, 0);
  const lengths = received.every(
    (chunk) => chunk.size === chunkLengthOf(size, chunk.index)
  );
  if (sum !== size || !lengths) return 'corrupt';
  const digest = treeDigestHex(
    received.map((chunk) => chunk.sha256),
    size
  );
  return digest === record.sha256 ? 'ok' : 'corrupt';
}

export async function completeBlob(
  deps: BlobServiceDeps,
  actorId: string,
  blobId: string
): Promise<void> {
  const record = await readBlobRecord(deps.db, blobId);
  if (record === undefined || record.actor_id !== actorId)
    throw new BlobRefusedError('blob_missing');
  if (record.state === 'ready') return;
  const verdict = treeVerdict(record, await receivedChunks(deps.db, blobId));
  if (verdict === 'incomplete') throw new BlobRefusedError('blob_incomplete');
  if (verdict === 'corrupt') {
    await discardBlob(deps, blobId);
    throw new BlobRefusedError('blob_corrupt');
  }
  const at = isoOf(deps.now());
  await deps.db.run(sql`
    UPDATE sync_engine_blobs
    SET state = ${'ready'}, received_bytes = size, ready_at = ${at},
      expires_at = ${isoOf(deps.now() + UNREFERENCED_BLOB_TTL_MS)},
      updated_at = ${at}
    WHERE blob_id = ${blobId} AND actor_id = ${actorId}
  `);
}
