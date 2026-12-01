import { afterEach, expect, test } from 'bun:test';
import { LAST_LOCAL_ACCOUNT_ID_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import { useFriendshipStatus } from '@libs/friends-client-ts/use-friendship-status';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library';
import { flush } from 'solid-js';

afterEach(cleanup);

const BOB = '5a59aace-737d-4a8b-a4c4-b5ff90ca743e';
const ALICE = '08ec5255-3ed5-4d8c-9ad9-bd183cb34448';

function slowFriendshipRead() {
  let hydrated = false;
  let asked = false;
  const listeners = new Set<() => void>();
  const engine = {
    watch: (query: Sql<Record<string, unknown>>) => {
      if (query.values.includes(ALICE)) asked = true;
      return {
        getSnapshot: () => (hydrated ? [{ status: 'friends' }] : []),
        getHydrated: () => hydrated,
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
  function Probe() {
    const status = useFriendshipStatus(() => ALICE);
    return <p data-testid="status">{status() ?? 'unknown'}</p>;
  }
  render(() => (
    <SecureStorageStoreProvider value={storage}>
      <SyncEngineProvider value={engine}>
        <Probe />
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

test('a friendship is unknown, never none, until the local friendship read answers', async () => {
  const device = slowFriendshipRead();
  await waitFor(() => expect(device.asked()).toBe(true));
  expect(screen.getByTestId('status').textContent).toBe('unknown');
  device.answer();
  await waitFor(() =>
    expect(screen.getByTestId('status').textContent).toBe('friends')
  );
});
