import { afterEach, expect, test } from 'bun:test';
import { NotificationsProviderRegistry } from '@libs/notifications-client-ts/notifications-provider-registry';
import { useNotificationsUnreadCount } from '@libs/notifications-client-ts/use-notifications-unread-count';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library';
import { flush } from 'solid-js';

afterEach(cleanup);

function slowLocalDatabase() {
  let hydrated = false;
  let asked = false;
  const listeners = new Set<() => void>();
  const engine = {
    watch: () => {
      asked = true;
      return {
        getSnapshot: () => (hydrated ? [{ count: 3 }] : []),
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
          <NotificationsProviderRegistry userId="person-1" deps={{} as never}>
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
