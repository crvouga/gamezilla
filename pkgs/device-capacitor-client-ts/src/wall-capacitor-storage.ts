import { wrapSecureStorage } from '@pkgs/secure-storage-root-shared-ts/contract';
import { createSecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin';

function missingItem(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message === 'Item with given key does not exist'
  );
}

export function nativeStorage() {
  return createSecureStorageStore(
    wrapSecureStorage({
      async getItem(key) {
        try {
          return (await SecureStoragePlugin.get({ key })).value;
        } catch (error) {
          if (missingItem(error)) return null;
          throw error;
        }
      },
      async setItem(key, value) {
        await SecureStoragePlugin.set({ key, value });
      },
      async deleteItem(key) {
        try {
          await SecureStoragePlugin.remove({ key });
        } catch (error) {
          if (!missingItem(error)) throw error;
        }
      },
    })
  );
}
