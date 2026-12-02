import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { TreeDigest } from '@pkgs/sync-engine-results-shared-ts/blob-bytes';
import { createTreeDigest } from '@pkgs/sync-engine-results-shared-ts/blob-bytes';
import type { BlobRef } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import { CONTENT_TYPE_PATTERN } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import {
  BLOB_CHUNK_BYTES,
  chunkCountOf,
  MAX_BLOB_BYTES,
  MAX_STAGED_BLOB_BYTES,
} from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import { BlobRefusedError } from '@pkgs/sync-engine-shared-ts/failures';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { BlobSource } from './blob-source';
import { sourceStream } from './blob-source';
import {
  deleteStagedBlobs,
  openStagedBlob,
  sealStagedBlob,
  stageChunk,
  stagedBytes,
} from './staged-blobs';

export type BlobPutOptions = { readonly contentType: string };

export type BlobPut = (
  source: BlobSource,
  options: BlobPutOptions
) => Promise<BlobRef>;

export type BlobPutDeps = {
  readonly db: SqlClient;
  readonly createId: CreateId;
  readonly now: () => number;
  readonly onStaged: () => void;
};

const MAX_STREAM_READS = MAX_BLOB_BYTES;

function mediaType(contentType: string): string {
  const base = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!CONTENT_TYPE_PATTERN.test(base)) throw new BlobRefusedError('blob_type');
  return base;
}

type Staging = {
  readonly deps: BlobPutDeps;
  readonly id: string;
  readonly tree: TreeDigest;
  readonly capacity: number;
  size: number;
  index: number;
};

async function writeChunk(staging: Staging, bytes: Uint8Array): Promise<void> {
  staging.size += bytes.byteLength;
  if (staging.size > MAX_BLOB_BYTES)
    throw new BlobRefusedError('blob_too_large');
  if (staging.size > staging.capacity) throw new BlobRefusedError('blob_quota');
  staging.tree.addChunk(bytes);
  await stageChunk(
    staging.deps.db,
    { blobId: staging.id, index: staging.index, bytes },
    staging.deps.now()
  );
  staging.index += 1;
}

type Fill = { buffer: Uint8Array; filled: number };

async function absorb(
  staging: Staging,
  fill: Fill,
  piece: Uint8Array
): Promise<void> {
  let offset = 0;
  const passes = Math.floor(piece.byteLength / BLOB_CHUNK_BYTES) + 2;
  for (let pass = 0; pass < passes && offset < piece.byteLength; pass++) {
    const take = Math.min(
      BLOB_CHUNK_BYTES - fill.filled,
      piece.byteLength - offset
    );
    fill.buffer.set(piece.subarray(offset, offset + take), fill.filled);
    fill.filled += take;
    offset += take;
    if (fill.filled === BLOB_CHUNK_BYTES) {
      await writeChunk(staging, fill.buffer);
      fill.buffer = new Uint8Array(BLOB_CHUNK_BYTES);
      fill.filled = 0;
    }
  }
}

async function flushTail(staging: Staging, fill: Fill): Promise<void> {
  if (fill.filled > 0)
    await writeChunk(staging, fill.buffer.subarray(0, fill.filled));
}

async function stageStream(
  staging: Staging,
  stream: ReadableStream<Uint8Array>
): Promise<void> {
  const reader = stream.getReader();
  const fill: Fill = { buffer: new Uint8Array(BLOB_CHUNK_BYTES), filled: 0 };
  try {
    for (let read = 0; read < MAX_STREAM_READS; read++) {
      const next = await reader.read();
      if (next.done) return await flushTail(staging, fill);
      await absorb(staging, fill, next.value);
    }
    throw new BlobRefusedError('blob_too_large');
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export function createBlobPut(deps: BlobPutDeps): BlobPut {
  return async (source, options) => {
    const contentType = mediaType(options.contentType);
    const id = deps.createId();
    const existing = await stagedBytes(deps.db);
    await openStagedBlob(deps.db, id, contentType, deps.now());
    const staging: Staging = {
      deps,
      id,
      tree: createTreeDigest(),
      capacity: MAX_STAGED_BLOB_BYTES - existing,
      size: 0,
      index: 0,
    };
    try {
      await stageStream(staging, sourceStream(source));
      if (staging.size === 0) throw new BlobRefusedError('blob_empty');
      const ref: BlobRef = {
        id,
        size: staging.size,
        contentType,
        sha256: staging.tree.hex(staging.size),
      };
      await sealStagedBlob(deps.db, ref, chunkCountOf(ref.size), deps.now());
      deps.onStaged();
      return ref;
    } catch (error) {
      await deleteStagedBlobs(deps.db, [id]);
      throw error;
    }
  };
}
