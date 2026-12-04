import { afterAll, beforeAll, beforeEach, describe } from 'bun:test';
import { runKvContractTests } from '@pkgs/kv-root-shared-ts/kv-contract';
import { KvImplWeb } from '@pkgs/kv-web-client-ts/impl-kv-web';

function createLocalStoragePolyfill(): Storage {
  const map = new Map<string, string>();
  const storage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  } satisfies Storage;
  return storage;
}

describe('KvImplWeb (port suite)', () => {
  let removedPolyfill = false;

  beforeAll(() => {
    if (typeof globalThis.localStorage === 'undefined') {
      Object.defineProperty(globalThis, 'localStorage', {
        value: createLocalStoragePolyfill(),
        configurable: true,
        writable: true,
      });
      removedPolyfill = true;
    }
  });

  afterAll(() => {
    if (removedPolyfill) {
      Reflect.deleteProperty(globalThis, 'localStorage');
    }
  });

  beforeEach(() => {
    globalThis.localStorage.clear();
  });

  runKvContractTests(() => new KvImplWeb());
});
