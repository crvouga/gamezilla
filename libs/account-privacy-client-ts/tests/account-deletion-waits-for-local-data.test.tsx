import { afterEach, expect, test } from 'bun:test';
import { useAccountDeletion } from '@libs/account-privacy-client-ts/use-account-deletion';
import { AuthClientProvider } from '@libs/auth-client-ts/auth-client-provider';
import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
import { AUTH_SESSION_INITIAL } from '@pkgs/auth-root-shared-ts/auth-session-state';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { LoggerProvider } from '@pkgs/logger-client-ts/solid';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { MutationClientContext } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { cleanup, screen, waitFor } from '@solidjs/testing-library';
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
        getSnapshot: () => [],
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
  const deletion = useAccountDeletion();
  return (
    <>
      <p data-testid="loading">{String(deletion.isLoading())}</p>
      <button type="button" onClick={deletion.review}>
        review
      </button>
      <p data-testid="confirming">{String(deletion.confirming())}</p>
    </>
  );
}

function mount(engine: SyncEngine) {
  const time = createHarnessClock();
  const storage = new SecureStorageStore({
    getItem: async () => null,
    setItem: async () => undefined,
    deleteItem: async () => undefined,
  });
  const port = {
    provider: 'better-auth',
    session: {
      getSnapshot: () => AUTH_SESSION_INITIAL,
      subscribe: () => () => undefined,
    },
  } as unknown as AuthClientPort;
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <LoggerProvider value={{ child: () => ({}) } as never}>
        <SecureStorageStoreProvider value={storage}>
          <AuthClientProvider port={port}>
            <IdProvider createId={() => 'id-1'} random={() => 0.5}>
              <MutationClientContext value={{} as never}>
                <SyncEngineProvider value={engine}>
                  <Probe />
                </SyncEngineProvider>
              </MutationClientContext>
            </IdProvider>
          </AuthClientProvider>
        </SecureStorageStoreProvider>
      </LoggerProvider>
    </ClockProvider>
  ));
}

test('account deletion is loading, and cannot be reviewed, until the local receipt and permissions answer', async () => {
  const device = slowLocalDatabase();
  mount(device.engine);
  await waitFor(() => expect(device.asked()).toBe(true));
  expect(screen.getByTestId('loading').textContent).toBe('true');
  screen.getByText('review').click();
  flush();
  expect(screen.getByTestId('confirming').textContent).toBe('false');
  device.answer();
  await waitFor(() =>
    expect(screen.getByTestId('loading').textContent).toBe('false')
  );
});
