import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

import { createWebSecureStorage } from '@pkgs/secure-storage-web-client-ts/impl-web';

function installMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) ?? null) : null;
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
  };
}

function defineGlobalStorage(
  name: 'localStorage' | 'sessionStorage',
  value: Storage
): void {
  Object.defineProperty(globalThis, name, { configurable: true, value });
}

// Swaps in fresh in-memory local and session storage before each test and
// restores the previous globals afterwards.
function useMemoryWebStorages(): {
  readonly local: Storage;
  readonly session: Storage;
} {
  const previousLocal = globalThis.localStorage;
  const previousSession = globalThis.sessionStorage;
  const current = {
    local: installMemoryStorage(),
    session: installMemoryStorage(),
  };
  beforeEach(() => {
    current.local = installMemoryStorage();
    current.session = installMemoryStorage();
    defineGlobalStorage('localStorage', current.local);
    defineGlobalStorage('sessionStorage', current.session);
  });
  afterEach(() => {
    defineGlobalStorage('localStorage', previousLocal);
    defineGlobalStorage('sessionStorage', previousSession);
  });
  return {
    get local() {
      return current.local;
    },
    get session() {
      return current.session;
    },
  };
}

describe('createWebSecureStorage', () => {
  const tabs = useMemoryWebStorages();

  // regression: new-tab-loses-local-account
  it('keeps the account alongside the session when a new tab opens', async () => {
    const storage = createWebSecureStorage();
    await storage.setItem('lastLocalAccountId', 'acct-tab-a');
    await storage.setItem('sessionToken', 'saved-session');
    tabs.session.clear();
    const nextTab = createWebSecureStorage();
    expect(await nextTab.getItem('lastLocalAccountId')).toBe('acct-tab-a');
    expect(await nextTab.getItem('sessionToken')).toBe('saved-session');
  });

  it('moves an existing tab account to persistent storage', async () => {
    tabs.session.setItem('lastLocalAccountId', 'existing-account');
    const storage = createWebSecureStorage();
    expect(await storage.getItem('lastLocalAccountId')).toBe(
      'existing-account'
    );
    expect(tabs.local.getItem('lastLocalAccountId')).toBe('existing-account');
    expect(tabs.session.getItem('lastLocalAccountId')).toBeNull();
  });

  it('keeps the current persistent account over an older tab account', async () => {
    tabs.session.setItem('lastLocalAccountId', 'old-account');
    tabs.local.setItem('lastLocalAccountId', 'current-account');
    const storage = createWebSecureStorage();
    expect(await storage.getItem('lastLocalAccountId')).toBe('current-account');
    await storage.deleteItem('lastLocalAccountId');
    expect(await storage.getItem('lastLocalAccountId')).toBeNull();
  });

  it('stores other keys in localStorage', async () => {
    const storage = createWebSecureStorage();
    await storage.setItem('deviceId', 'dev-1');
    expect(tabs.local.getItem('deviceId')).toBe('dev-1');
    expect(tabs.session.getItem('deviceId')).toBeNull();
  });
});

describe('createWebSecureStorage cross-tab events', () => {
  useMemoryWebStorages();

  it('reports the keys another tab changed, and only those it owns', () => {
    const storage = createWebSecureStorage();
    const changed: string[] = [];
    const stop = storage.subscribe?.((key) => changed.push(key));
    const fromOtherTab = (key: string | null, storageArea: Storage) =>
      globalThis.dispatchEvent(
        Object.assign(new Event('storage'), { key, storageArea })
      );
    fromOtherTab('sessionToken', globalThis.localStorage);
    fromOtherTab('sessionToken', globalThis.sessionStorage);
    fromOtherTab(null, globalThis.localStorage);
    expect(changed).toEqual(['sessionToken']);
    stop?.();
    fromOtherTab('sessionToken', globalThis.localStorage);
    expect(changed).toEqual(['sessionToken']);
  });
});
