// @io-wall-ok storage

import { tryAcquireSyncOwnerLease } from '@libs/app-root-shared-ts/sync-owner-lock';
import type { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import {
  createSessionIdentityPort,
  type IdentityStorage,
} from '@pkgs/uuid-shared-ts/session-identity';

function browserStorage(storage: () => Storage): IdentityStorage {
  return {
    read: async (key) => storage().getItem(key),
    write: async (key, value) => {
      if (value === null) storage().removeItem(key);
      else storage().setItem(key, value);
    },
  };
}

export function wallSessionIdentity(storage?: SecureStorageStore) {
  if (storage !== undefined)
    return createSessionIdentityPort({
      storage: {
        read: (key) => storage.storage.getItem(key),
        write: (key, value) => storage.write(key, value),
      },
    });
  return createSessionIdentityPort({
    storage: browserStorage(() => localStorage),
    tabStorage: browserStorage(() => sessionStorage),
    claim: (key) => tryAcquireSyncOwnerLease(key, true),
  });
}
