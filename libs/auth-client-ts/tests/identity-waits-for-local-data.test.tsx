import { afterEach, expect, test } from 'bun:test';
import { useSignInState } from '@libs/auth-client-ts/access-facts';
import { AuthClientProvider } from '@libs/auth-client-ts/auth-client-provider';
import {
  useCurrentUser,
  useSessionAccountEmail,
} from '@libs/auth-client-ts/use-current-user';
import { LAST_LOCAL_ACCOUNT_ID_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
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

function slowLocalDatabase() {
  let hydrated = false;
  let askedAboutUser = false;
  const listeners = new Set<() => void>();
  const rowsFor = (query: Sql<Record<string, unknown>>) =>
    query.sql.includes('is_anon') ? [{ is_anon: 1 }] : [];
  const engine = {
    watch: (query: Sql<Record<string, unknown>>) => {
      if (query.sql.includes('is_anon') && query.values.includes(BOB)) {
        askedAboutUser = true;
      }
      return {
        getSnapshot: () => (hydrated ? rowsFor(query) : []),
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
  render(() => (
    <SecureStorageStoreProvider value={storage}>
      <AuthClientProvider port={{ provider: 'better-auth' } as AuthClientPort}>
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
