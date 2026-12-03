import { technicalKey } from '@libs/product-identity-shared-ts/technical-names';
import {
  type AuthClientStorage,
  type BearerTokenStore,
  createBearerTokenStore,
} from '@pkgs/auth-inhouse-shared-ts/bearer-token-store';
import type { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';

export const AUTH_BEARER_STORAGE_KEY = technicalKey('auth.bearer');

export function createAppBearerTokenStore(
  storage: AuthClientStorage
): BearerTokenStore {
  return createBearerTokenStore({
    storage,
    storageKey: AUTH_BEARER_STORAGE_KEY,
  });
}

export function createSecureStoreAuthClientStorage(
  store: SecureStorageStore
): AuthClientStorage {
  return {
    getItem: (key) => store.getValue(key),
    setItem: (key, value) => {
      void store.write(key, value).catch(() => undefined);
    },
    removeItem: (key) => {
      void store.write(key, null).catch(() => undefined);
    },
    getItemAsync: (key) => store.hydrate(key),
    setItemAsync: (key, value) => store.write(key, value),
    deleteItemAsync: (key) => store.write(key, null),
  };
}
