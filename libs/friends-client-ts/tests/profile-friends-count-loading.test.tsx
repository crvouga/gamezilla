import { afterEach, expect, test } from 'bun:test';
import { LAST_LOCAL_ACCOUNT_ID_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import { DeferredFriendsCount } from '@libs/friends-client-ts/deferred-friends-count';
import { ProfileFriendsCount } from '@libs/friends-client-ts/profile-friends-stats-view';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { StaticAppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { cleanup, screen, waitFor } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { fakeRowEngine, type Row } from './fake-sync-engine';

afterEach(cleanup);

const BOB = '5a59aace-737d-4a8b-a4c4-b5ff90ca743e';
const ALICE_FRIENDSHIP = {
  friend_id: '08ec5255-3ed5-4d8c-9ad9-bd183cb34448',
  username: 'alice',
  avatar_config: null,
  friends_since: '2024-06-01T00:00:01.000Z',
};

function slowFriendsRead() {
  let hydrated = false;
  let asked = false;
  const listeners = new Set<() => void>();
  const engine = fakeRowEngine(
    (query: Sql<Row>) => {
      const disabled = query.sql.includes('WHERE false');
      if (!disabled) asked = true;
      return {
        getSnapshot: () => (disabled || !hydrated ? [] : [ALICE_FRIENDSHIP]),
        getHydrated: () => disabled || hydrated,
        subscribe: (listener: () => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      };
    },
    {
      status: {
        getSnapshot: () => ({ ...INITIAL_SYNC_STATUS, hasEverSynced: true }),
        subscribe: () => () => undefined,
      },
    }
  );
  const storage = new SecureStorageStore({
    getItem: async (key: string) =>
      key === LAST_LOCAL_ACCOUNT_ID_KEY ? BOB : null,
    setItem: async () => undefined,
    deleteItem: async () => undefined,
  });
  const { container } = renderWithI18n(() => (
    <SecureStorageStoreProvider value={storage}>
      <SyncEngineProvider value={engine}>
        <StaticAppRouterProvider
          router={{
            push: () => undefined,
            replace: () => undefined,
            back: () => undefined,
            canGoBack: () => false,
          }}
        >
          <ProfileFriendsCount />
        </StaticAppRouterProvider>
      </SyncEngineProvider>
    </SecureStorageStoreProvider>
  ));
  return {
    container,
    asked: () => asked,
    answer: () => {
      hydrated = true;
      for (const listener of listeners) listener();
      flush();
    },
  };
}

test('the friend count waits for the friends read instead of saying 0', async () => {
  // regression: profile-friend-count-zero-while-loading
  const device = slowFriendsRead();
  await waitFor(() => expect(device.asked()).toBe(true));
  expect(screen.queryByTestId(Handles.profileFriendsCount)).toBeNull();
  device.answer();
  await waitFor(() =>
    expect(screen.getByTestId(Handles.profileFriendsCount).textContent).toBe(
      '1'
    )
  );
});

test('the count keeps one height while its code and its friends are on the way', async () => {
  // regression: profile-friend-count-placeholder-shifts-layout
  const downloading = renderWithI18n(() => <DeferredFriendsCount />);
  const whileDownloading = downloading.container.innerHTML;
  cleanup();
  const device = slowFriendsRead();
  await waitFor(() => expect(device.asked()).toBe(true));
  expect(whileDownloading).toContain('–');
  expect(device.container.innerHTML).toBe(whileDownloading);
});
