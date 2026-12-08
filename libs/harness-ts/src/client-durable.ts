// @io-wall-ok storage
import { clearNamespacedAuthClientStorage } from '@pkgs/auth-inhouse-client-ts/bearer-token-storage-web';
import {
  clearNamespacedKvWeb,
  dumpNamespacedKvWeb,
} from '@pkgs/kv-web-client-ts/impl-kv-web-namespaced';
import { clearNamespacedWebSecureStorage } from '@pkgs/secure-storage-web-client-ts/impl-web';

export type ClientStorageSnapshot = {
  readonly local: Record<string, string>;
  readonly session: Record<string, string>;
};

function dumpStoragePrefix(
  storage: Storage | undefined,
  namespace: string
): Record<string, string> {
  if (storage === undefined) return {};
  const prefix = `${namespace}.`;
  const out: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const value = storage.getItem(key);
    if (value !== null) out[key.slice(prefix.length)] = value;
  }
  return out;
}

function clearStoragePrefix(
  storage: Storage | undefined,
  namespace: string
): void {
  if (storage === undefined) return;
  const prefix = `${namespace}.`;
  const doomed: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(prefix)) doomed.push(key);
  }
  for (const key of doomed) storage.removeItem(key);
}

function writeStoragePrefix(
  storage: Storage | undefined,
  namespace: string,
  entries: Readonly<Record<string, string>>
): void {
  if (storage === undefined) return;
  for (const [rel, value] of Object.entries(entries)) {
    storage.setItem(`${namespace}.${rel}`, value);
  }
}

export function dumpProductHarnessClientStorage(
  namespace: string
): ClientStorageSnapshot {
  return {
    local: dumpNamespacedKvWeb(namespace),
    session: dumpStoragePrefix(globalThis.sessionStorage, namespace),
  };
}

export function dumpProductHarnessClientDurable(
  namespace: string
): Record<string, string> {
  return {
    ...dumpNamespacedKvWeb(namespace),
    ...dumpStoragePrefix(globalThis.sessionStorage, namespace),
  };
}

export function clearProductHarnessClientDurable(namespace: string): void {
  clearNamespacedKvWeb(namespace);
  clearNamespacedAuthClientStorage(namespace);
  clearNamespacedWebSecureStorage(namespace);
  clearStoragePrefix(globalThis.sessionStorage, namespace);
}

export function restoreProductHarnessClientStorage(
  namespace: string,
  snapshot: ClientStorageSnapshot
): void {
  clearProductHarnessClientDurable(namespace);
  writeStoragePrefix(globalThis.localStorage, namespace, snapshot.local);
  writeStoragePrefix(globalThis.sessionStorage, namespace, snapshot.session);
}

export function restoreProductHarnessClientDurable(
  namespace: string,
  entries: Record<string, string>
): void {
  clearProductHarnessClientDurable(namespace);
  writeStoragePrefix(globalThis.localStorage, namespace, entries);
}
