import { afterEach, expect, test } from 'bun:test';
import { LAST_LOCAL_ACCOUNT_ID_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import { ModerationProvider } from '@libs/moderation-client-ts/moderation-context';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { storedText } from '@libs/moderation-shared-ts/user-written';
import { useKnownUserProfiles } from '@libs/user-search-client-ts/use-known-user-profiles';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { syncEngineDouble, watchRows } from './sync-engine-double';

afterEach(cleanup);

const ME = '5a59aace-737d-4a8b-a4c4-b5ff90ca743e';
const ALICE = {
  id: '08ec5255-3ed5-4d8c-9ad9-bd183cb34448',
  username: 'alice',
  avatar_config: null,
};

test('known people report loading until the local profile read answers', () => {
  let hydrated = false;
  const listeners = new Set<() => void>();
  const engine = syncEngineDouble({
    watch: watchRows(() => ({
      rows: () => (hydrated ? [ALICE] : []),
      hydrated: () => hydrated,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    })),
    status: {
      getSnapshot: () => INITIAL_SYNC_STATUS,
      subscribe: () => () => undefined,
    },
  });
  const storage = new SecureStorageStore({
    getItem: async (key: string) =>
      key === LAST_LOCAL_ACCOUNT_ID_KEY ? ME : null,
    setItem: async () => undefined,
    deleteItem: async () => undefined,
  });
  let read: ReturnType<typeof useKnownUserProfiles> | undefined;
  const Probe = () => {
    read = useKnownUserProfiles(() => '');
    return null;
  };
  renderWithI18n(() => (
    <SecureStorageStoreProvider value={storage}>
      <ModerationProvider rules={shippedModerationRules()}>
        <SyncEngineProvider value={engine}>
          <Probe />
        </SyncEngineProvider>
      </ModerationProvider>
    </SecureStorageStoreProvider>
  ));
  expect(read?.isLoading()).toBe(true);
  expect(read?.profiles()).toEqual([]);
  hydrated = true;
  for (const listener of listeners) listener();
  flush();
  expect(read?.isLoading()).toBe(false);
  expect(
    read?.profiles().map((profile) => storedText(profile.username))
  ).toEqual(['alice']);
});
