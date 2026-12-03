// @io-wall-ok dynamic
import type { CacheStorageLike } from '@pkgs/object-store-opfs-shared-ts/impl-cache-api';
import { createCacheApiObjectStore } from '@pkgs/object-store-opfs-shared-ts/impl-cache-api';
import { createOpfsObjectStore } from '@pkgs/object-store-opfs-shared-ts/impl-opfs';
import type { OpfsDirHandle } from '@pkgs/object-store-opfs-shared-ts/opfs';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';

type BrowserStorageGlobals = {
  navigator?: { storage?: { getDirectory?: () => Promise<OpfsDirHandle> } };
  caches?: CacheStorageLike;
};

function browserGlobals(): BrowserStorageGlobals {
  return globalThis as unknown as BrowserStorageGlobals;
}

export function wallOpfsRoot(): (() => Promise<OpfsDirHandle>) | null {
  const storage = browserGlobals().navigator?.storage;
  const getDirectory = storage?.getDirectory;
  if (storage === undefined || typeof getDirectory !== 'function') return null;
  return () => getDirectory.call(storage);
}

export function wallCacheStorage(): CacheStorageLike | null {
  const caches = browserGlobals().caches;
  if (caches === undefined || typeof caches.open !== 'function') return null;
  return caches;
}

export function createBrowserObjectStore(options: {
  readonly baseDir: string;
}): ObjectStore {
  const getRoot = wallOpfsRoot();
  if (getRoot !== null) {
    return createOpfsObjectStore({ baseDir: options.baseDir, getRoot });
  }
  const caches = wallCacheStorage();
  if (caches !== null) {
    return createCacheApiObjectStore({ baseDir: options.baseDir, caches });
  }
  throw new Error(
    'createBrowserObjectStore: neither OPFS nor Cache API is available'
  );
}
