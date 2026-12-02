import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

import { asKeyword, asKeywordRecord } from '@pkgs/keyword-shared-ts/keyword';
import {
  clearNamespacedKvWeb,
  dumpNamespacedKvWeb,
  KvImplWebNamespaced,
} from '@pkgs/kv-web-client-ts/impl-kv-web-namespaced';
import {
  clearNamespacedWebSecureStorage,
  createNamespacedWebSecureStorage,
} from '@pkgs/secure-storage-web-client-ts/impl-web';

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

function dumpSessionPrefix(
  storage: Storage,
  namespace: string
): Record<string, string> {
  const prefix = `${namespace}.`;
  const out: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key === null || !key.startsWith(prefix)) continue;
    const value = storage.getItem(key);
    if (value !== null) out[key.slice(prefix.length)] = value;
  }
  return out;
}

function dumpClientDurable(namespace: string): Record<string, string> {
  return {
    ...dumpNamespacedKvWeb(namespace),
    ...dumpSessionPrefix(globalThis.sessionStorage, namespace),
  };
}

function restoreClientDurable(
  namespace: string,
  entries: Record<string, string>
): void {
  clearNamespacedKvWeb(namespace);
  clearNamespacedWebSecureStorage(namespace);
  for (const [rel, value] of Object.entries(entries)) {
    globalThis.localStorage.setItem(`${namespace}.${rel}`, value);
  }
}

describe('namespaced web durable dump (product-harness clientKv)', () => {
  const storages = useMemoryWebStorages();

  it('round-trips session capability and kv across namespaces', async () => {
    const fromNs = 'harness_client_alice_e0';
    const toNs = 'harness_client_alice_e1';
    const secure = createNamespacedWebSecureStorage(fromNs);
    const kv = new KvImplWebNamespaced(fromNs);

    await secure.setItem('sessionToken', 'tok-abc');
    await secure.setItem('sessionExpiresAt', '2099-01-01T00:00:00.000Z');
    await secure.setItem('deviceId', 'dev-1');
    await secure.setItem('lastLocalAccountId', 'acct-1');
    await kv.put(
      asKeyword('playground.test/row'),
      asKeywordRecord({ 'playground.test/value': 'yes' }, 'durable test')
    );

    const dump = dumpClientDurable(fromNs);
    expect(dump['sessionToken']).toBe('tok-abc');
    expect(dump['deviceId']).toBe('dev-1');
    expect(dump['lastLocalAccountId']).toBe('acct-1');
    expect(dump['playground.test/row']).toBeDefined();

    clearNamespacedKvWeb(fromNs);
    clearNamespacedWebSecureStorage(fromNs);
    restoreClientDurable(toNs, dump);

    const restoredSecure = createNamespacedWebSecureStorage(toNs);
    const restoredKv = new KvImplWebNamespaced(toNs);
    expect(await restoredSecure.getItem('sessionToken')).toBe('tok-abc');
    expect(await restoredSecure.getItem('sessionExpiresAt')).toBe(
      '2099-01-01T00:00:00.000Z'
    );
    expect(await restoredSecure.getItem('deviceId')).toBe('dev-1');
    expect(await restoredSecure.getItem('lastLocalAccountId')).toBe('acct-1');
    expect(storages.session.getItem(`${toNs}.lastLocalAccountId`)).toBeNull();
    expect(storages.local.getItem(`${toNs}.lastLocalAccountId`)).toBe('acct-1');

    const row = await restoredKv.get(asKeyword('playground.test/row'));
    expect(row?.[asKeyword('playground.test/value')]).toBe('yes');
  });
});
