import { afterEach, expect, test } from 'bun:test';
import { useAccountDeletion } from '@libs/account-privacy-client-ts/use-account-deletion';
import { AuthClientProvider } from '@libs/auth-client-ts/auth-client-provider';
import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
import { AUTH_SESSION_INITIAL } from '@pkgs/auth-root-shared-ts/auth-session-state';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  LoggerProvider,
  type LoggerProviderProps,
} from '@pkgs/logger-client-ts/solid';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import type { MutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import { MutationClientContext } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { cleanup, screen, waitFor } from '@solidjs/testing-library';
import { flush } from 'solid-js';

afterEach(cleanup);

function unusedMember(): never {
  throw new Error('test fake member is not used by this test');
}

function fakeSyncEngine(overrides: Partial<SyncEngine>): SyncEngine {
  return {
    db: {
      connect: unusedMember,
      disconnect: unusedMember,
      query: unusedMember,
      run: unusedMember,
      transaction: unusedMember,
      prepare: unusedMember,
    },
    watch: unusedMember,
    openQuery: unusedMember,
    connect: async () => undefined,
    disconnect: async () => undefined,
    clearLocalData: async () => undefined,
    waitForFirstSync: async () => undefined,
    refreshQueries: async () => undefined,
    subscribeQuery: unusedMember,
    subscribeQueries: unusedMember,
    status: {
      getSnapshot: () => ({ ...INITIAL_SYNC_STATUS, hasEverSynced: true }),
      subscribe: () => () => undefined,
    },
    mutationOutcome: unusedMember,
    mutationFeedback: unusedMember,
    listRejections: unusedMember,
    unheardRefusals: unusedMember,
    pendingMutationCount: unusedMember,
    wakeUploads: () => undefined,
    notifyLocalMutation: () => undefined,
    ensurePush: () => undefined,
    openOperation: unusedMember,
    blobs: { put: unusedMember },
    cancelUnacceptedMutation: unusedMember,
    registerMutationDrain: unusedMember,
    ...overrides,
  };
}

function slowLocalDatabase() {
  let hydrated = false;
  let asked = false;
  const listeners = new Set<() => void>();
  const engine = fakeSyncEngine({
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

function silentLogger(): LoggerProviderProps['value'] {
  const logger: LoggerProviderProps['value'] = {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
    child: () => logger,
  };
  return logger;
}

function fakeAuthPort(): AuthClientPort {
  return {
    provider: 'better-auth',
    session: {
      getSnapshot: () => AUTH_SESSION_INITIAL,
      subscribe: () => () => undefined,
      refresh: async () => undefined,
    },
    signIn: unusedMember,
    requestEmailLink: unusedMember,
    signInWithEmailLink: unusedMember,
    signOut: unusedMember,
    signOutEverywhere: unusedMember,
    listIdentities: unusedMember,
    prepareLink: unusedMember,
    linkProvider: unusedMember,
    unlinkProvider: unusedMember,
    createSeparateAccount: unusedMember,
    getFreshToken: unusedMember,
  };
}

function fakeMutationClient(): MutationClient {
  return {
    query: unusedMember,
    mutate: unusedMember,
    drain: unusedMember,
  };
}

function mount(engine: SyncEngine) {
  const time = createHarnessClock();
  const storage = new SecureStorageStore({
    getItem: async () => null,
    setItem: async () => undefined,
    deleteItem: async () => undefined,
  });
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <LoggerProvider value={silentLogger()}>
        <SecureStorageStoreProvider value={storage}>
          <AuthClientProvider port={fakeAuthPort()}>
            <IdProvider createId={() => 'id-1'} random={() => 0.5}>
              <MutationClientContext value={fakeMutationClient()}>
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
