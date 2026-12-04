import { afterEach, expect, test } from 'bun:test';
import { useSignInState } from '@libs/auth-client-ts/access-facts';
import { AuthClientProvider } from '@libs/auth-client-ts/auth-client-provider';
import {
  useCurrentUser,
  useSessionAccountEmail,
} from '@libs/auth-client-ts/use-current-user';
import { LAST_LOCAL_ACCOUNT_ID_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import {
  AUTH_SESSION_INITIAL,
  type AuthSessionStore,
} from '@pkgs/auth-root-shared-ts/auth-session-state';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type {
  SyncEngine,
  WatchSubscription,
} from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { authClientPortDouble } from './auth-client-port-double';
import { syncEngineDouble } from './sync-engine-double';

afterEach(cleanup);

const BOB = '5a59aace-737d-4a8b-a4c4-b5ff90ca743e';

const idleSession: AuthSessionStore = {
  getSnapshot: () => AUTH_SESSION_INITIAL,
  subscribe: () => () => undefined,
  refresh: async () => undefined,
};

function slowLocalDatabase() {
  let hydrated = false;
  let askedAboutUser = false;
  const listeners = new Set<() => void>();
  const engine: SyncEngine = syncEngineDouble({
    watch: <T extends Record<string, unknown>>(
      query: Sql<T>
    ): WatchSubscription<readonly T[]> => {
      if (query.sql.includes('is_anon') && query.values.includes(BOB)) {
        askedAboutUser = true;
      }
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
  });
  return {
    engine,
    askedAboutUser: () => askedAboutUser,
    answer: () => {
      hydrated = true;
      for (const listener of listeners) listener();
      flush();
    },
  };
}

function Probe() {
  const signIn = useSignInState();
  const user = useCurrentUser();
  const email = useSessionAccountEmail();
  return (
    <>
      <p data-testid="sign-in">
        {signIn() === null ? 'deciding' : String(signIn())}
      </p>
      <p data-testid="user-loading">{String(user.isLoading)}</p>
      <p data-testid="email-loading">{String(email.isLoading())}</p>
    </>
  );
}

function mount(engine: SyncEngine) {
  const storage = new SecureStorageStore({
    getItem: async (key: string) =>
      key === LAST_LOCAL_ACCOUNT_ID_KEY ? BOB : null,
    setItem: async () => undefined,
    deleteItem: async () => undefined,
  });
  const port = authClientPortDouble({
    provider: 'better-auth',
    session: idleSession,
  });
  render(() => (
    <SecureStorageStoreProvider value={storage}>
      <AuthClientProvider port={port}>
        <SyncEngineProvider value={engine}>
          <Probe />
        </SyncEngineProvider>
      </AuthClientProvider>
    </SecureStorageStoreProvider>
  ));
}

test('a device with an account but no session is neither signed in nor signed out until its local user row answers', async () => {
  const device = slowLocalDatabase();
  mount(device.engine);
  await waitFor(() => expect(device.askedAboutUser()).toBe(true));
  expect(screen.getByTestId('sign-in').textContent).toBe('deciding');
  expect(screen.getByTestId('user-loading').textContent).toBe('true');
  expect(screen.getByTestId('email-loading').textContent).toBe('true');
  device.answer();
  await waitFor(() =>
    expect(screen.getByTestId('sign-in').textContent).toBe('false')
  );
  expect(screen.getByTestId('user-loading').textContent).toBe('false');
  expect(screen.getByTestId('email-loading').textContent).toBe('false');
});
