// @io-wall-ok storage dynamic
import { lazyOnce } from './process-state';

type StorageEntry = {
  readonly map: Map<string, string>;
};

const stores = new Map<string, StorageEntry>();

function storeFor(kind: 'local' | 'session'): StorageEntry {
  const key = kind;
  let entry = stores.get(key);
  if (entry === undefined) {
    entry = { map: new Map() };
    stores.set(key, entry);
  }
  return entry;
}

function makeStorage(kind: 'local' | 'session'): Storage {
  const entry = storeFor(kind);
  return {
    get length() {
      return entry.map.size;
    },
    clear() {
      entry.map.clear();
    },
    getItem(key: string) {
      return entry.map.get(key) ?? null;
    },
    key(index: number) {
      const keys = [...entry.map.keys()];
      return keys[index] ?? null;
    },
    removeItem(key: string) {
      entry.map.delete(key);
    },
    setItem(key: string, value: string) {
      entry.map.set(key, value);
    },
  };
}

const installPolyfill = lazyOnce(installNodeLocalStoragePolyfill);

export function ensureNodeLocalStoragePolyfill(): void {
  installPolyfill();
}

function installNodeLocalStoragePolyfill(): void {
  if (typeof globalThis.localStorage === 'undefined') {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      enumerable: true,
      value: makeStorage('local'),
    });
  }
  if (typeof globalThis.sessionStorage === 'undefined') {
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      enumerable: true,
      value: makeStorage('session'),
    });
  }
}

export function clearNodeLocalStoragePolyfill(): void {
  for (const entry of stores.values()) {
    entry.map.clear();
  }
}
