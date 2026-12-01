import { readBytes } from '@pkgs/object-store-root-shared-ts/helpers';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type {
  BlobRange,
  BlobStore,
} from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import { BLOB_CHUNK_BYTES } from '@pkgs/sync-engine-results-shared-ts/blob-wire';

const PREFIX = 'sync-blobs/';
const CONTENT_TYPE = 'application/octet-stream';

const chunkKey = (blobId: string, index: number): string =>
  `${PREFIX}${blobId}/chunk-${String(index).padStart(6, '0')}`;

function rangeStream(
  objects: ObjectStore,
  blobId: string,
  range: BlobRange
): ReadableStream<Uint8Array> {
  const end = range.offset + range.length;
  let index = Math.floor(range.offset / BLOB_CHUNK_BYTES);
  const last = Math.floor((end - 1) / BLOB_CHUNK_BYTES);
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (index > last) {
        controller.close();
        return;
      }
      const stored = await objects.get(chunkKey(blobId, index));
      if (stored === null) {
        controller.error(new Error('A stored file chunk is missing.'));
        return;
      }
      const bytes = await readBytes(stored.body);
      const base = index * BLOB_CHUNK_BYTES;
      const from = Math.max(range.offset, base) - base;
      const to = Math.min(end, base + bytes.byteLength) - base;
      index += 1;
      controller.enqueue(bytes.subarray(from, to));
    },
  });
}

export function createObjectStoreBlobStore(objects: ObjectStore): BlobStore {
  return {
    putChunk: (blobId, index, bytes) =>
      objects.put(chunkKey(blobId, index), bytes, CONTENT_TYPE),
    async open(blobId, range) {
      const first = Math.floor(range.offset / BLOB_CHUNK_BYTES);
      if (!(await objects.head(chunkKey(blobId, first)))) return null;
      return rangeStream(objects, blobId, range);
    },
    async delete(blobId) {
      const keys = await objects.listKeys(`${PREFIX}${blobId}/`);
      if (keys.length > 0) await objects.deleteMany(keys);
    },
  };
}
