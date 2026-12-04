import { afterEach, expect, test } from 'bun:test';
import { useLiveActivity } from '@libs/observatory-client-ts/use-live-activity';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { WatchSubscription } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { createRouter, memoryHistory } from '@solidjs/router';
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { fakeSyncEngine } from './fake-sync-engine';

afterEach(cleanup);

function slowLocalDatabase() {
  let hydrated = false;
  let asked = false;
  const listeners = new Set<() => void>();
  function subscription<T>(): WatchSubscription<readonly T[]> {
    return {
      getSnapshot: () => [],
      getHydrated: () => hydrated,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  }
  const engine = fakeSyncEngine({
    watch: <T extends Record<string, unknown>>() => {
      asked = true;
      return subscription<T>();
    },
  });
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
  const activity = useLiveActivity();
  return <p data-testid="activity">{activity()?.activity ?? 'unknown'}</p>;
}

test('a person is not reported as browsing until their local searches and games answer', async () => {
  const device = slowLocalDatabase();
  const Router = createRouter({ routes: [], history: memoryHistory() });
  const storage = new SecureStorageStore({
    getItem: async () => null,
    setItem: async () => undefined,
    deleteItem: async () => undefined,
  });
  render(() => (
    <Router>
      {() => (
        <SecureStorageStoreProvider value={storage}>
          <SyncEngineProvider value={device.engine}>
            <Probe />
          </SyncEngineProvider>
        </SecureStorageStoreProvider>
      )}
    </Router>
  ));
  await waitFor(() => expect(device.asked()).toBe(true));
  expect(screen.getByTestId('activity').textContent).toBe('unknown');
  device.answer();
  await waitFor(() =>
    expect(screen.getByTestId('activity').textContent).toBe('browsing')
  );
});
