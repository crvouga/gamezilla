// @io-wall-ok storage
import { wrapSecureStorage } from '@pkgs/secure-storage-root-shared-ts/contract';
import type { SecureStorage } from '@pkgs/secure-storage-root-shared-ts/interface';

export function createWebSecureStorage(): SecureStorage {
  return persistentStorage('');
}

export function createNamespacedWebSecureStorage(
  namespace: string
): SecureStorage {
  return persistentStorage(`${namespace}.`);
}

function persistentStorage(prefix: string): SecureStorage {
  return wrapSecureStorage({
    peekItem(key: string): string | null {
      if (typeof globalThis.localStorage === 'undefined') return null;
      const physicalKey = prefix + key;
      return (
        globalThis.localStorage.getItem(physicalKey) ??
        globalThis.sessionStorage?.getItem(physicalKey) ??
        null
      );
    },
    async getItem(key: string): Promise<string | null> {
      assertLocalStorageAvailable();
      const physicalKey = prefix + key;
      const persisted = globalThis.localStorage.getItem(physicalKey);
      if (persisted !== null) return persisted;
      const previous = globalThis.sessionStorage?.getItem(physicalKey) ?? null;
      if (previous !== null) {
        globalThis.localStorage.setItem(physicalKey, previous);
        globalThis.sessionStorage.removeItem(physicalKey);
      }
      return previous;
    },
    async setItem(key: string, value: string): Promise<void> {
      assertLocalStorageAvailable();
      globalThis.localStorage.setItem(prefix + key, value);
      globalThis.sessionStorage?.removeItem(prefix + key);
    },
    async deleteItem(key: string): Promise<void> {
      assertLocalStorageAvailable();
      globalThis.localStorage.removeItem(prefix + key);
      globalThis.sessionStorage?.removeItem(prefix + key);
    },
    subscribe(listener: (key: string) => void): () => void {
      if (typeof globalThis.addEventListener !== 'function')
        return () => undefined;
      const onStorage = (event: StorageEvent): void => {
        if (event.storageArea !== globalThis.localStorage) return;
        if (event.key === null || !event.key.startsWith(prefix)) return;
        listener(event.key.slice(prefix.length));
      };
      globalThis.addEventListener('storage', onStorage);
      return () => {
        globalThis.removeEventListener('storage', onStorage);
      };
    },
  });
}

export function clearNamespacedWebSecureStorage(namespace: string): void {
  const prefix = `${namespace}.`;
  clearStorageKeysWithPrefix(globalThis.localStorage, prefix);
  clearStorageKeysWithPrefix(globalThis.sessionStorage, prefix);
}

function clearStorageKeysWithPrefix(
  storage: Storage | undefined,
  prefix: string
): void {
  if (storage === undefined) return;
  const toRemove: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key !== null && key.startsWith(prefix)) {
      toRemove.push(key);
    }
  }
  for (const key of toRemove) {
    storage.removeItem(key);
  }
}

function assertLocalStorageAvailable(): void {
  if (typeof globalThis.localStorage === 'undefined') {
    throw new Error(
      'localStorage is not available — SecureStorage cannot be used on this platform'
    );
  }
}
