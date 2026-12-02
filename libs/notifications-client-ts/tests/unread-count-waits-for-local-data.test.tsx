import { afterEach, expect, test } from 'bun:test';
import { NotificationsProviderRegistry } from '@libs/notifications-client-ts/notifications-provider-registry';
import { useNotificationsUnreadCount } from '@libs/notifications-client-ts/use-notifications-unread-count';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type {
  SyncEngine,
  WatchSubscription,
} from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library';
import { flush } from 'solid-js';

afterEach(cleanup);

/** A member this test never reaches: calling it is a bug in the test. */
function unusedMember(name: string): () => never {
  return () => {
    throw new Error(`${name} is not used by this test`);
  };
}

function slowLocalDatabase() {
  let hydrated = false;
  let asked = false;
  const listeners = new Set<() => void>();
  const engine: SyncEngine = {
    db: {
      connect: unusedMember('db.connect'),
      disconnect: unusedMember('db.disconnect'),
      query: unusedMember('db.query'),
      run: unusedMember('db.run'),
      transaction: unusedMember('db.transaction'),
      prepare: unusedMember('db.prepare'),
    },
    // The inbox's unread count reads no rows here: an empty answer is a
    // known count of zero, so the test only sees unknown versus known.
    watch: <T extends Record<string, unknown>>(): WatchSubscription<
      readonly T[]
    > => {
      asked = true;
      return {
        getSnapshot: () => [],
        getHydrated: () => hydrated,
        subscribe: (listener: () => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      };
    },
    openQuery: unusedMember('openQuery'),
    connect: unusedMember('connect'),
    disconnect: unusedMember('disconnect'),
    clearLocalData: unusedMember('clearLocalData'),
    waitForFirstSync: unusedMember('waitForFirstSync'),
    refreshQueries: unusedMember('refreshQueries'),
    subscribeQuery: unusedMember('subscribeQuery'),
    subscribeQueries: unusedMember('subscribeQueries'),
    status: {
      getSnapshot: () => ({ ...INITIAL_SYNC_STATUS, hasEverSynced: true }),
      subscribe: () => () => undefined,
    },
    mutationOutcome: unusedMember('mutationOutcome'),
    mutationFeedback: unusedMember('mutationFeedback'),
    listRejections: unusedMember('listRejections'),
    unheardRefusals: unusedMember('unheardRefusals'),
    pendingMutationCount: unusedMember('pendingMutationCount'),
    wakeUploads: unusedMember('wakeUploads'),
    notifyLocalMutation: unusedMember('notifyLocalMutation'),
    ensurePush: unusedMember('ensurePush'),
    registerMutationDrain: unusedMember('registerMutationDrain'),
  };
  return {
    engine,
    asked: () => asked,
    answer: () => {
      hydrated = true;
      for (const listener of listeners) listener();
      flush();
    },
  };
}

function Probe() {
  const count = useNotificationsUnreadCount();
  return <p data-testid="count">{count() === null ? 'unknown' : 'known'}</p>;
}

test('the unread count is unknown, never zero, until the local inbox answers', async () => {
  const device = slowLocalDatabase();
  const time = createHarnessClock();
  const storage = new SecureStorageStore({
    getItem: async () => null,
    setItem: async () => undefined,
    deleteItem: async () => undefined,
  });
  render(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <SecureStorageStoreProvider value={storage}>
        <SyncEngineProvider value={device.engine}>
          <NotificationsProviderRegistry
            userId="person-1"
            deps={{
              apiBaseUrl: 'https://inbox.test',
              fetchFn: unusedMember('fetchFn'),
            }}
          >
            <Probe />
          </NotificationsProviderRegistry>
        </SyncEngineProvider>
      </SecureStorageStoreProvider>
    </ClockProvider>
  ));
  await waitFor(() => expect(device.asked()).toBe(true));
  expect(screen.getByTestId('count').textContent).toBe('unknown');
  device.answer();
  await waitFor(() =>
    expect(screen.getByTestId('count').textContent).toBe('known')
  );
});
