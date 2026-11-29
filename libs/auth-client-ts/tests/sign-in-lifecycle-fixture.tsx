import { AuthClientProvider } from '@libs/auth-client-ts/auth-client-provider';
import { useSignInPending } from '@libs/auth-client-ts/sign-in-pending';
import {
  type UseSignInModalLifecycleResult,
  useSignInModalLifecycle,
} from '@libs/auth-client-ts/use-sign-in-modal-lifecycle';
import {
  SESSION_TOKEN_KEY,
  SIGN_IN_PENDING_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
import {
  AUTH_SESSION_INITIAL,
  type AuthSessionState,
} from '@pkgs/auth-root-shared-ts/auth-session-state';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { createInMemorySecureStorage } from '@pkgs/secure-storage-root-shared-ts/impl-memory';
import { createSecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { createRouter, memoryHistory } from '@solidjs/router';
import { render } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';

export type SignInReturnOptions = {
  /** How long the person stayed at the provider before coming back. */
  readonly returnedAfterMs?: number;
};

/** A device that comes back from the provider with its sign-in pending. */
export async function signInReturnFixture(options: SignInReturnOptions = {}) {
  const time = createHarnessClock();
  const store = createSecureStorageStore(createInMemorySecureStorage());
  await store.write(
    SIGN_IN_PENDING_KEY,
    JSON.stringify({
      startedAt: '1970-01-01T00:00:00.000Z',
      returnHref: '/more/account',
    })
  );
  await store.hydrate(SESSION_TOKEN_KEY);
  time.clock.advance(options.returnedAfterMs ?? 0);
  let state: AuthSessionState = AUTH_SESSION_INITIAL;
  const listeners = new Set<() => void>();
  const publish = (next: AuthSessionState) => {
    state = next;
    for (const listener of listeners) listener();
  };
  const unused = async (): Promise<never> => {
    throw new Error('Unexpected auth operation');
  };
  const port: AuthClientPort = {
    provider: 'callback-fixture',
    signIn: unused,
    requestEmailLink: unused,
    signInWithEmailLink: unused,
    signOut: unused,
    signOutEverywhere: unused,
    listIdentities: unused,
    prepareLink: unused,
    linkProvider: unused,
    unlinkProvider: unused,
    createSeparateAccount: unused,
    getFreshToken: unused,
    session: {
      getSnapshot: () => state,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      refresh: async () => {},
    },
  };
  const Router = createRouter({ routes: [], history: memoryHistory() });
  /** The app context a returned sign-in resumes in. */
  function Providers(props: { readonly children: JSX.Element }): JSX.Element {
    return (
      <Router>
        {() => (
          <ClockProvider clock={time.clock} timers={time.timers}>
            <SecureStorageStoreProvider value={store}>
              <AuthClientProvider port={port}>
                {props.children}
              </AuthClientProvider>
            </SecureStorageStoreProvider>
          </ClockProvider>
        )}
      </Router>
    );
  }
  return { time, store, publish, Providers };
}

export async function signInLifecycleFixture(
  options: SignInReturnOptions = {}
) {
  const world = await signInReturnFixture(options);
  let lifecycle!: UseSignInModalLifecycleResult;
  function Probe() {
    const pending = useSignInPending();
    lifecycle = useSignInModalLifecycle({
      resumePending: () => pending.isHydrated() && pending.pending() !== null,
    });
    return null;
  }
  const view = render(() => (
    <world.Providers>
      <Probe />
    </world.Providers>
  ));
  return {
    time: world.time,
    store: world.store,
    publish: world.publish,
    lifecycle,
    dispose: view.unmount,
  };
}
