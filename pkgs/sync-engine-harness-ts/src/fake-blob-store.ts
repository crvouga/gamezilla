import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import type { StoredObject } from '@pkgs/object-store-root-shared-ts/interface';
import type { BlobStore } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import { createObjectStoreBlobStore } from '@pkgs/sync-engine-server-ts/object-store-blob-store';

export type FakeBlobStore = BlobStore & {
  readonly blobIds: () => Promise<readonly string[]>;
  readonly chunkCount: (blobId: string) => Promise<number>;
  readonly corruptStored: (blobId: string) => Promise<void>;
  readonly failNextPuts: (count: number) => void;
  readonly putCount: () => number;
  readonly storeReads: () => number;
};

const PREFIX = 'sync-blobs/';

class CountingObjects extends ObjectStoreImplInMemory {
  reads = 0;

  override async get(key: string): Promise<StoredObject | null> {
    this.reads += 1;
    return super.get(key);
  }
}

export function createFakeBlobStore(): FakeBlobStore {
  const objects = new CountingObjects();
  const inner = createObjectStoreBlobStore(objects);
  let failures = 0;
  let puts = 0;
  const keysOf = async (blobId: string) =>
    objects.listKeys(`${PREFIX}${blobId}/chunk-`);
  return {
    putChunk: async (blobId, index, bytes) => {
      if (failures > 0) {
        failures -= 1;
        throw new Error('fake blob store: write failed');
      }
      puts += 1;
      await inner.putChunk(blobId, index, bytes);
    },
    open: (blobId, range) => inner.open(blobId, range),
    delete: (blobId) => inner.delete(blobId),
    blobIds: async () => {
      const keys = await objects.listKeys(PREFIX);
      return [...new Set(keys.map((key) => key.split('/')[1] ?? ''))].sort();
    },
    chunkCount: async (blobId) => (await keysOf(blobId)).length,
    corruptStored: async (blobId) => {
      const [first] = await keysOf(blobId);
      if (first === undefined) return;
      const stored = await objects.get(first);
      const bytes = new Uint8Array(
        await new Response(stored?.body).arrayBuffer()
      );
      bytes[0] = (bytes[0] ?? 0) ^ 0xff;
      await objects.put(first, bytes, 'application/octet-stream');
    },
    failNextPuts: (count) => {
      failures = count;
    },
    putCount: () => puts,
    storeReads: () => objects.reads,
  };
}
