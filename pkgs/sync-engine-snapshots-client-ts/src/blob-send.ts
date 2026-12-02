import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { sha256BytesHex } from '@pkgs/sync-engine-results-shared-ts/blob-bytes';
import type { BlobTransport } from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import {
  chunkLengthOf,
  UPLOAD_CONCURRENCY,
} from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import { BlobRefusedError } from '@pkgs/sync-engine-shared-ts/failures';
import {
  markChunkSent,
  markStagedReady,
  readStagedChunk,
  resetSentChunks,
  type StagedBlobRow,
  unsentChunkIndexes,
} from './staged-blobs';

export type BlobSendDeps = {
  readonly db: SqlClient;
  readonly transport: BlobTransport;
  readonly now: () => number;
  readonly changed: () => void;
  readonly isActive: () => boolean;
};

async function sendChunk(
  deps: BlobSendDeps,
  blob: StagedBlobRow,
  index: number
): Promise<void> {
  const bytes = await readStagedChunk(deps.db, blob.blob_id, index);
  if (bytes === null || bytes.byteLength !== chunkLengthOf(blob.size, index))
    throw new BlobRefusedError('blob_corrupt');
  await deps.transport.putChunk({
    id: blob.blob_id,
    index,
    bytes,
    sha256: sha256BytesHex(bytes),
    declaration: {
      size: Number(blob.size),
      contentType: blob.content_type,
      sha256: blob.sha256,
    },
  });
  await markChunkSent(
    deps.db,
    { blobId: blob.blob_id, index, length: bytes.byteLength },
    deps.now()
  );
  deps.changed();
}

async function sendAll(
  deps: BlobSendDeps,
  blob: StagedBlobRow,
  indexes: readonly number[]
): Promise<void> {
  let next = 0;
  const failures: unknown[] = [];
  const worker = async (): Promise<void> => {
    for (let claimed = 0; claimed < indexes.length; claimed++) {
      if (failures.length > 0 || !deps.isActive()) return;
      const index = indexes[next];
      next += 1;
      if (index === undefined) return;
      try {
        await sendChunk(deps, blob, index);
      } catch (error) {
        failures.push(error);
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(UPLOAD_CONCURRENCY, indexes.length) }, worker)
  );
  if (failures.length > 0) throw failures[0];
}

export async function sendBlob(
  deps: BlobSendDeps,
  blob: StagedBlobRow
): Promise<boolean> {
  const status = await deps.transport.status(blob.blob_id);
  if (status.state !== 'ready') {
    const size = Number(blob.size);
    const received = status.received.filter(
      (index) => index >= 0 && index < blob.chunk_count
    );
    const sent = received.reduce(
      (total, index) => total + chunkLengthOf(size, index),
      0
    );
    await deps.db.transaction((tx) =>
      resetSentChunks(
        tx,
        blob.blob_id,
        { received, uploadedBytes: sent },
        deps.now()
      )
    );
    deps.changed();
    await sendAll(deps, blob, await unsentChunkIndexes(deps.db, blob.blob_id));
    if (!deps.isActive()) return false;
    await deps.transport.complete(blob.blob_id);
  }
  await deps.db.transaction((tx) =>
    markStagedReady(tx, blob.blob_id, deps.now())
  );
  deps.changed();
  return true;
}
