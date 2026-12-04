// @io-wall-ok timers
import { afterEach, describe, expect, test } from 'bun:test';
import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import { ClientEnvProvider } from '@libs/app-env-client-ts/client-env-context';
import type { AppSyncEnginePool } from '@libs/app-env-client-ts/sync-engine-pool';
import { createAppSyncEnginePool } from '@libs/app-env-client-ts/sync-engine-pool';
import { AppCompositionProvider } from '@libs/app-root-client-ts/app-subs-context';
import { LocalIdentityProvider } from '@libs/app-root-client-ts/identity-context';
import { useSyncEngineBootViews } from '@libs/app-root-client-ts/use-sync-engine-boot-views';
import { createAppBearerTokenStore } from '@libs/app-root-shared-ts/auth-client-storage';
import {
  TEST_LOCAL_SQL_GLOBAL,
  type TestLocalSql,
} from '@libs/app-root-shared-ts/test-local-sql';
import { AuthClientProvider } from '@libs/auth-client-ts/auth-client-provider';
import {
  DEVICE_ID_KEY,
  LAST_LOCAL_ACCOUNT_ID_KEY,
  SESSION_TOKEN_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import { composeSubClients } from '@libs/sub-client-ts/compose-client';
import { composeSubs } from '@libs/sub-shared-ts/compose';
import { createInhouseAuthClient } from '@pkgs/auth-inhouse-client-ts/create-inhouse-auth-client';
import { createInMemoryAuthClientStorage } from '@pkgs/auth-inhouse-shared-ts/bearer-token-store';
import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { LoggerProvider } from '@pkgs/logger-client-ts/solid';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { createInMemorySecureStorage } from '@pkgs/secure-storage-root-shared-ts/impl-memory';
import { createSecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { createFaultInjectingSqlClient } from '@pkgs/sql-client-root-shared-ts/fault-injecting-sql-client';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { STORAGE_FAULTS } from '@pkgs/sql-client-root-shared-ts/storage-faults';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { render } from '@solidjs/testing-library';
import { clientEnvDouble } from './client-env-double';
import { STORAGE_FAULT_NAMES } from './storage-fault-names';

type BootState = 'loading' | 'ready' | 'error' | 'stuck';

const UNREADABLE_DATA: readonly (keyof typeof STORAGE_FAULTS)[] = [
  'corrupt',
  'notADatabase',
];

const opened: SqlClient[] = [];

afterEach(async () => {
  for (const client of opened.splice(0).reverse()) await client.disconnect();
});

async function openMockingbird(): Promise<SqlClient> {
  const client = SqlClientImplMockingbirdSqlite.open();
  await client.connect();
  opened.push(client);
  return client;
}

const app = composeSubs([]);

function Probe(props: { readonly onState: (state: BootState) => void }) {
  const views = useSyncEngineBootViews({ userId: () => 'alice' });
  const state = (): BootState => {
    if (views.bootError() !== null) return 'error';
    if (views.stuckError() !== null) return 'stuck';
    if (views.ready() !== null) return 'ready';
    return 'loading';
  };
  return (
    <div
      data-state={(() => {
        props.onState(state());
        return state();
      })()}
    />
  );
}

type Boot = {
  readonly state: () => BootState;
  readonly clock: ReturnType<typeof createHarnessClock>;
  readonly unmount: () => void;
};

type BootOptions = {
  readonly openSqlClient: ClientEnv['openSqlClient'];
  readonly loadApp?: () => Promise<typeof app>;
  readonly pool?: (real: AppSyncEnginePool) => AppSyncEnginePool;
  readonly freshToken?: AuthClientPort['getFreshToken'];
  readonly sessionToken?: string;
};

async function savedDeviceStorage(
  sessionToken: string | undefined
): Promise<ClientEnv['secureStorage']> {
  const storage = createInMemorySecureStorage();
  await storage.setItem(LAST_LOCAL_ACCOUNT_ID_KEY, 'alice');
  await storage.setItem(DEVICE_ID_KEY, 'device-1');
  if (sessionToken !== undefined) {
    await storage.setItem(SESSION_TOKEN_KEY, sessionToken);
  }
  return createSecureStorageStore(storage);
}

function bootEnv(
  clock: ReturnType<typeof createHarnessClock>,
  store: ClientEnv['secureStorage'],
  openSqlClient: ClientEnv['openSqlClient']
): ClientEnv {
  let ids = 0;
  return clientEnvDouble({
    clock: clock.clock,
    timers: clock.timers,
    createId: () => `id-${++ids}`,
    server: () =>
      Promise.resolve(
        new Response(JSON.stringify({ responses: [] }), {
          headers: { 'content-type': 'application/json' },
        })
      ),
    openSqlClient,
    secureStorage: store,
  });
}

function bootAuthPort(
  env: ClientEnv,
  freshToken: AuthClientPort['getFreshToken'] | undefined
): AuthClientPort {
  const port = createInhouseAuthClient({
    baseURL: env.serverUrl,
    clock: env.clock,
    timers: env.timers,
    fetch: env.server,
    bearerStore: createAppBearerTokenStore(createInMemoryAuthClientStorage()),
    callbackUrl: `${env.serverUrl}/sso-callback`,
  });
  if (freshToken !== undefined) port.getFreshToken = freshToken;
  return port;
}

function renderBoot(args: {
  readonly env: ClientEnv;
  readonly pool: AppSyncEnginePool;
  readonly store: ClientEnv['secureStorage'];
  readonly port: AuthClientPort;
  readonly loadApp: () => Promise<typeof app>;
  readonly onState: (state: BootState) => void;
}) {
  return render(() => (
    <LoggerProvider value={createNoopLogger()}>
      <ClientEnvProvider env={args.env} syncEnginePool={args.pool}>
        <AppCompositionProvider
          value={{
            clients: composeSubClients([]),
            loadApp: args.loadApp,
          }}
        >
          <SecureStorageStoreProvider value={args.store}>
            <AuthClientProvider port={args.port}>
              <LocalIdentityProvider>
                <Probe onState={args.onState} />
              </LocalIdentityProvider>
            </AuthClientProvider>
          </SecureStorageStoreProvider>
        </AppCompositionProvider>
      </ClientEnvProvider>
    </LoggerProvider>
  ));
}

async function boot(options: BootOptions): Promise<Boot> {
  const clock = createHarnessClock();
  const store = await savedDeviceStorage(options.sessionToken);
  const env = bootEnv(clock, store, options.openSqlClient);
  const port = bootAuthPort(env, options.freshToken);
  const real = createAppSyncEnginePool({
    loadMutations: () => app.mutations(),
  });
  const pool = options.pool?.(real) ?? real;
  let latest: BootState = 'loading';
  const view = renderBoot({
    env,
    pool,
    store,
    port,
    loadApp: options.loadApp ?? (() => Promise.resolve(app)),
    onState: (state) => {
      latest = state;
    },
  });
  return { state: () => latest, clock, unmount: view.unmount };
}

async function until(done: () => boolean): Promise<void> {
  for (let turn = 0; turn < 400 && !done(); turn += 1) await Bun.sleep(0);
}

const MATCH_ID = '75e5838e-216c-4d18-bb14-c7a8cb948be3';

async function openMatchResults(
  revision: number,
  outcome: string
): Promise<SqlClient> {
  const db = await openMockingbird();
  await db.run(
    sql`CREATE TABLE match_results (id TEXT PRIMARY KEY, revision INTEGER, outcome TEXT)`
  );
  await db.run(
    sql`INSERT INTO match_results VALUES (${MATCH_ID}, ${revision}, ${outcome})`
  );
  return db;
}

function readMatchResults(): Promise<string> {
  const hook: TestLocalSql = Reflect.get(globalThis, TEST_LOCAL_SQL_GLOBAL);
  return hook.query(
    ['SELECT revision, outcome FROM match_results WHERE id = ', ''],
    [MATCH_ID]
  );
}

describe('booting the app', () => {
  // regression: superseded-boot-exposes-stale-device-board
  test('a late database open cannot replace the recorded winner on the active device', async () => {
    const hooks = process.env['VITE_TEST_HOOKS'];
    process.env['VITE_TEST_HOOKS'] = '1';
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const finished = Promise.withResolvers<void>();
    const retired = await boot({
      openSqlClient: () => openMatchResults(0, 'ongoing'),
      pool: (real) => ({
        ...real,
        getOrCreate: async (args) => {
          const engine = await real.getOrCreate(args);
          started.resolve();
          await release.promise;
          finished.resolve();
          return engine;
        },
      }),
    });
    await started.promise;
    retired.unmount();
    const active = await boot({
      openSqlClient: () => openMatchResults(8, 'black'),
    });
    try {
      await until(() => active.state() === 'ready');
      expect(JSON.parse(await readMatchResults())).toEqual([
        { revision: 8, outcome: 'black' },
      ]);
      release.resolve();
      await finished.promise;
      await Bun.sleep(0);
      expect(JSON.parse(await readMatchResults())).toEqual([
        { revision: 8, outcome: 'black' },
      ]);
    } finally {
      release.resolve();
      active.unmount();
      if (hooks === undefined) delete process.env['VITE_TEST_HOOKS'];
      else process.env['VITE_TEST_HOOKS'] = hooks;
    }
  });
});

describe('booting with a saved session', () => {
  test('a rejected bearer exposes the auth port’s ordinary and forced token refresh', async () => {
    const refreshes: unknown[] = [];
    let refresh: AuthClientPort['getFreshToken'] | undefined;
    const b = await boot({
      openSqlClient: openMockingbird,
      sessionToken: 'bound-account-session',
      freshToken: async (options) => {
        refreshes.push(options);
        return 'provider-session-not-yet-bound';
      },
      pool: (real) => ({
        ...real,
        getOrCreate: (args) => {
          refresh = args.getFreshAuthToken;
          return real.getOrCreate(args);
        },
      }),
    });
    try {
      await until(() => b.state() === 'ready');
      expect(b.state()).toBe('ready');
      expect(await refresh?.()).toBe('provider-session-not-yet-bound');
      expect(refreshes).toEqual([undefined]);
      expect(await refresh?.({ skipCache: true })).toBe(
        'provider-session-not-yet-bound'
      );
      expect(refreshes).toEqual([undefined, { skipCache: true }]);
    } finally {
      b.unmount();
    }
  });

  test('opens on a healthy database', async () => {
    const b = await boot({ openSqlClient: openMockingbird });
    await until(() => b.state() === 'ready');
    expect(b.state()).toBe('ready');
    b.unmount();
  });

  // regression: local-sqlite-failure-stops-boot
  test('shows recovery when the durable database cannot be opened', async () => {
    const b = await boot({
      openSqlClient: () => Promise.reject(new Error('no worker could start')),
    });
    await until(() => b.state() === 'error');
    expect(b.state()).toBe('error');
    b.unmount();
  });
});

describe('booting with a damaged database', () => {
  test.each(UNREADABLE_DATA)(
    'opens when the durable database can no longer be read (%s)',
    async (name) => {
      const b = await boot({
        openSqlClient: async () => {
          const faulty = createFaultInjectingSqlClient(await openMockingbird());
          faulty.breakWith(STORAGE_FAULTS[name]);
          return faulty.client;
        },
      });
      await until(() => b.state() === 'ready');
      expect(b.state()).toBe('ready');
      b.unmount();
    }
  );

  test.each(
    STORAGE_FAULT_NAMES.filter((name) => !UNREADABLE_DATA.includes(name))
  )(
    'shows recovery when the durable database is dead on arrival (%s)',
    async (name) => {
      const b = await boot({
        openSqlClient: async () => {
          const faulty = createFaultInjectingSqlClient(await openMockingbird());
          faulty.breakWith(STORAGE_FAULTS[name]);
          return faulty.client;
        },
      });
      await until(() => b.state() === 'error');
      expect(b.state()).toBe('error');
      b.unmount();
    }
  );
});

describe('booting with background sync', () => {
  // regression: local-sqlite-boot-connect-failure
  test('opens when the engine fails to start syncing', async () => {
    const b = await boot({
      openSqlClient: openMockingbird,
      pool: (real) => ({
        ...real,
        getOrCreate: async (args) => ({
          ...(await real.getOrCreate(args)),
          connect: () => Promise.reject(new Error('push could not attach')),
        }),
      }),
    });
    await until(() => b.state() === 'ready');
    expect(b.state()).toBe('ready');
    b.unmount();
  });

  // regression: boot-waits-for-background-sync
  test('opens while starting background sync remains pending', async () => {
    let connecting = false;
    const b = await boot({
      openSqlClient: openMockingbird,
      pool: (real) => ({
        ...real,
        getOrCreate: async (args) => ({
          ...(await real.getOrCreate(args)),
          connect: () => {
            connecting = true;
            return new Promise<void>(() => undefined);
          },
        }),
      }),
    });
    await until(() => connecting);
    expect(connecting).toBe(true);
    await until(() => b.state() === 'ready');
    expect(b.state()).toBe('ready');
    b.clock.clock.advance(30_000);
    expect(b.state()).toBe('ready');
    b.unmount();
  });
});

describe('a boot that is not about the database', () => {
  test('names a module that cannot load', async () => {
    const b = await boot({
      openSqlClient: openMockingbird,
      loadApp: () => Promise.reject(new Error('Failed to fetch module')),
    });
    await until(() => b.state() === 'error');
    expect(b.state()).toBe('error');
    b.unmount();
  });
});
