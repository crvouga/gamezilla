import type { SecureStorage } from '@pkgs/secure-storage-root-shared-ts/interface';
import type { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import { createSubscriptionSignal } from '@pkgs/solid-context-client-ts/subscription-signal';
import type { JSX } from '@solidjs/web';
import { type Accessor, onCleanup, type ParentProps } from 'solid-js';

const SecureStorageContext = defineContext<SecureStorage>('SecureStorage');

export type SecureStorageProviderProps = ParentProps<{
  readonly value: SecureStorage;
}>;

export const SecureStorageProvider: (
  props: SecureStorageProviderProps
) => JSX.Element = SecureStorageContext.Provider;

export function useSecureStorage(): SecureStorage {
  return SecureStorageContext.use();
}

export function useSecureStorageOptional(): SecureStorage | undefined {
  return SecureStorageContext.useOptional();
}

const SecureStorageStoreContext =
  defineContext<SecureStorageStore>('SecureStorageStore');

export type SecureStorageStoreProviderProps = ParentProps<{
  readonly value: SecureStorageStore;
}>;

export const SecureStorageStoreProvider: (
  props: SecureStorageStoreProviderProps
) => JSX.Element = SecureStorageStoreContext.Provider;

export function useSecureStorageStore(): SecureStorageStore {
  return SecureStorageStoreContext.use();
}

export function useSecureStorageStoreOptional():
  | SecureStorageStore
  | undefined {
  return SecureStorageStoreContext.useOptional();
}

export type SecureStorageItem = {
  readonly value: Accessor<string | null>;
  readonly isHydrated: Accessor<boolean>;
  readonly setValue: (next: string | null) => Promise<void>;
};

const NO_STORE_ITEM: SecureStorageItem = {
  value: () => null,
  isHydrated: () => true,
  setValue: () => Promise.resolve(),
};

export function createSecureStorageItemOptional(
  key: string
): SecureStorageItem {
  const store = useSecureStorageStoreOptional();
  if (store === undefined) return NO_STORE_ITEM;
  return createSecureStorageItemWithStore(key, store);
}

export function createSecureStorageItem(key: string): SecureStorageItem {
  const store = useSecureStorageStore();
  return createSecureStorageItemWithStore(key, store);
}

function createSecureStorageItemWithStore(
  key: string,
  store: SecureStorageStore
): SecureStorageItem {
  const subscribe = (listener: () => void) => store.subscribe(key, listener);
  const value = createSubscriptionSignal({
    getSnapshot: () => store.getValue(key),
    subscribe,
  });
  const isHydrated = createSubscriptionSignal({
    getSnapshot: () => store.isHydrated(key),
    subscribe,
  });

  let cancelled = false;
  onCleanup(() => {
    cancelled = true;
  });
  void store.hydrate(key).catch(() => {
    if (cancelled) return;
    store.setValue(key, null);
  });

  return {
    value,
    isHydrated,
    setValue: (next) => store.write(key, next),
  };
}
