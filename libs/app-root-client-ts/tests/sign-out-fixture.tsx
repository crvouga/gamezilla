import { createOfflineAuthClient } from '@libs/app-root-client-ts/offline-auth-client';
import { createOfflineNetworkController } from '@libs/app-root-client-ts/offline-network-controller';
import { AuthBridge } from '@libs/auth-client-ts/auth-bridge';
import { AuthClientProvider } from '@libs/auth-client-ts/auth-client-provider';
import { ConfigServiceProvider } from '@libs/auth-client-ts/config-service-context';
import { useSignOut } from '@libs/auth-client-ts/use-sign-out';
import {
  DEVICE_ID_KEY,
  LAST_LOCAL_ACCOUNT_ID_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import { SessionCapabilityStore } from '@libs/auth-shared-ts/session-capability';
import { createInhouseAuthClient } from '@pkgs/auth-inhouse-client-ts/create-inhouse-auth-client';
import { createBearerTokenStore } from '@pkgs/auth-inhouse-shared-ts/bearer-token-store';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { AppLifecycleProvider } from '@pkgs/device-client-ts/solid';
import { HttpClientProvider } from '@pkgs/http-client-client-ts/solid';
import { HttpNetworkError } from '@pkgs/http-client-shared-ts/http-network-error';
import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { LoggerProvider } from '@pkgs/logger-client-ts/solid';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { createInMemorySecureStorage } from '@pkgs/secure-storage-root-shared-ts/impl-memory';
import { createSecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { alwaysOnLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { render } from '@solidjs/testing-library';
import { silentOfflineLogger } from './offline-test-logger';

export const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
export const GUEST_ID = '22222222-2222-4222-8222-222222222222';

type SignOutFixtureOptions = {
  readonly online: boolean;
  readonly hydrated: boolean;
  readonly providerSession: boolean;
  readonly revoke?: () => Promise<Response>;
  readonly refresh?: () => Promise<Response>;
};

/** The scripted answer for the calls that the sign-out flow makes, or undefined for the default. */
function scriptedResponse(
  url: string,
  options: SignOutFixtureOptions
): Promise<Response> | Response | undefined {
  if (url.includes('/auth/sign-out') && options.revoke) return options.revoke();
  if (url.includes('/identity/refresh') && options.refresh) {
    return options.refresh();
  }
  if (url.includes('/auth/session') && !options.providerSession) {
    return new Response('{}', { status: 503 });
  }
  return undefined;
}

function defaultBody(url: string): unknown {
  if (url.includes('/auth/session')) {
    return { user: { id: 'external-user', email: 'alice@example.test' } };
  }
  if (url.includes('/identity/refresh')) return { accountId: ACCOUNT_ID };
  if (url.includes('/identity/anon/ensure')) {
    return { userId: GUEST_ID, isAnon: true };
  }
  return {};
}

function fixtureFetch(options: SignOutFixtureOptions): HttpFetch {
  return async (input) => {
    if (!options.online) throw new HttpNetworkError('offline');
    const url = String(input);
    const scripted = scriptedResponse(url, options);
    if (scripted !== undefined) return scripted;
    return Response.json(defaultBody(url));
  };
}

async function seededStorage() {
  const store = createSecureStorageStore(createInMemorySecureStorage());
  await store.write(DEVICE_ID_KEY, '33333333-3333-4333-8333-333333333333');
  await store.write(LAST_LOCAL_ACCOUNT_ID_KEY, ACCOUNT_ID);
  await new SessionCapabilityStore(store).write({
    token: 'saved-session',
    expiresAt: null,
    externalUserId: 'external-user',
  });
  const bearer = createBearerTokenStore({ storageKey: 'test.bearer' });
  await bearer.write('saved-session');
  return { store, bearer };
}

function signOutProbe() {
  let signOut: () => Promise<void> = async () => {
    throw new Error('Probe not mounted');
  };
  function Probe() {
    signOut = useSignOut();
    return null;
  }
  return { Probe, signOut: () => signOut() };
}

function renderSignOut(args: {
  readonly time: ReturnType<typeof createHarnessClock>;
  readonly store: Awaited<ReturnType<typeof seededStorage>>['store'];
  readonly fetch: HttpFetch;
  readonly port: ReturnType<typeof createOfflineAuthClient>;
  readonly Probe: () => null;
}) {
  return render(() => (
    <ClockProvider clock={args.time.clock} timers={args.time.timers}>
      <AppLifecycleProvider value={alwaysOnLifecycle()}>
        <IdProvider createId={() => GUEST_ID} random={() => 0.5}>
          <LoggerProvider value={createNoopLogger()}>
            <HttpClientProvider value={{ fetch: args.fetch }}>
              <SecureStorageStoreProvider value={args.store}>
                <ConfigServiceProvider
                  value={{ getApiUrl: () => 'http://localhost' }}
                >
                  <AuthClientProvider port={args.port}>
                    <AuthBridge>
                      <args.Probe />
                    </AuthBridge>
                  </AuthClientProvider>
                </ConfigServiceProvider>
              </SecureStorageStoreProvider>
            </HttpClientProvider>
          </LoggerProvider>
        </IdProvider>
      </AppLifecycleProvider>
    </ClockProvider>
  ));
}

export async function signOutFixture(options: SignOutFixtureOptions) {
  const { online, hydrated } = options;
  const time = createHarnessClock();
  const { store, bearer } = await seededStorage();
  const fetch = fixtureFetch(options);
  const inner = createInhouseAuthClient({
    baseURL: 'http://localhost',
    ...time,
    fetch,
    bearerStore: bearer,
    callbackUrl: 'test://callback',
    openAuthSession: async () => ({ type: 'cancel' }),
  });
  if (hydrated) await inner.session.refresh();
  const offline = createOfflineNetworkController(
    new KvImplInMemory(),
    silentOfflineLogger
  );
  await offline.ready();
  offline.setOffline(!online);
  const port = createOfflineAuthClient(
    offline,
    inner,
    () => online,
    async () => undefined
  );
  const probe = signOutProbe();
  const view = renderSignOut({ time, store, fetch, port, Probe: probe.Probe });
  return {
    store,
    bearer,
    port,
    signOut: probe.signOut,
    dispose: view.unmount,
  };
}
