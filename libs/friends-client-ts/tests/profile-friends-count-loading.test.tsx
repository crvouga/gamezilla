/** @jsxImportSource @solidjs/web */
/**
 * The profile's friend count is a fact, so it never says "0" before this
 * device has read its friends.
 */
import { afterEach, expect, test } from 'bun:test';
import { LAST_LOCAL_ACCOUNT_ID_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import { ProfileFriendsCount } from '@libs/friends-client-ts/profile-friends-stats-view';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { StaticAppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library';
import { flush } from 'solid-js';

afterEach(cleanup);

const BOB = '5a59aace-737d-4a8b-a4c4-b5ff90ca743e';
const ALICE_FRIENDSHIP = {
  friend_id: '08ec5255-3ed5-4d8c-9ad9-bd183cb34448',
  username: 'alice',
  avatar_config: null,
  friends_since: '2024-06-01T00:00:01.000Z',
};

/** A device whose friends read has not answered yet. */
function slowFriendsRead() {
  let hydrated = false;
  let asked = false;
  const listeners = new Set<() => void>();
  const engine = {
    watch: (query: Sql<Record<string, unknown>>) => {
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
    status: {
      getSnapshot: () => ({ ...INITIAL_SYNC_STATUS, hasEverSynced: true }),
      subscribe: () => () => undefined,
    },
  } as unknown as SyncEngine;
  const storage = new SecureStorageStore({
    getItem: async (key: string) =>
      key === LAST_LOCAL_ACCOUNT_ID_KEY ? BOB : null,
    setItem: async () => undefined,
    deleteItem: async () => undefined,
  });
  render(() => (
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
