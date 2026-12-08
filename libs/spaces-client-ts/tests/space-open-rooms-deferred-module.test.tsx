// @io-wall-ok timers
import { afterEach, expect, test } from 'bun:test';
import { AuthClientProvider } from '@libs/auth-client-ts/auth-client-provider';
import { ConfigServiceProvider } from '@libs/auth-client-ts/config-service-context';
import {
  DEVICE_ID_KEY,
  LAST_LOCAL_ACCOUNT_ID_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import {
  AppGamesProvider,
  createDeferredGameRegistry,
  type DeferredGameRegistry,
  type GameRegistry,
  type GameRegistrySource,
} from '@libs/spaces-client-ts/games-provider';
import { RoomTransportFactoryProvider } from '@libs/spaces-client-ts/room-transport-factory';
import { SpaceOpenRoomsProvider } from '@libs/spaces-client-ts/space-open-rooms-context';
import { useSpaceOpenRoomEntry } from '@libs/spaces-client-ts/space-open-rooms-store';
import type { GameDefinition } from '@libs/spaces-shared-ts/game';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  AppLifecycleProvider,
  type AppLifecycleProviderProps,
} from '@pkgs/device-client-ts/solid';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { LoggerProvider } from '@pkgs/logger-client-ts/solid';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { cleanup, render } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { type ComponentProps, createEffect, Errored } from 'solid-js';
import {
  answeredEmpty,
  settledQuerySubscription,
  syncEngineDouble,
  watchRows,
} from './sync-engine-double';

afterEach(cleanup);

const SPACE_ID = '33333333-3333-4333-8333-333333333333';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const DEVICE_ID = '22222222-2222-4222-8222-222222222222';

const stubGame: GameDefinition = {
  id: 'stub-game',
  commandRouters: [],
  eventRouters: [],
  recoverEffects: () => [],
};

const ALWAYS_ON_LIFECYCLE: AppLifecycleProviderProps['value'] = {
  isForeground: () => true,
  isOnline: () => true,
  subscribe: () => () => undefined,
};

function stubTransport(): ClientTransport {
  return {
    isConnected: false,
    connect: () => undefined,
    sendJson: () => undefined,
    subscribe: () => () => undefined,
    onHandlers: () => () => undefined,
    destroy: () => undefined,
  };
}

function stubAuthPort(): ComponentProps<typeof AuthClientProvider>['port'] {
  const noop = () => Promise.resolve();
  return {
    provider: 'test',
    session: {
      getSnapshot: () => ({ isHydrated: true, session: null, error: null }),
      subscribe: () => () => undefined,
      refresh: noop,
    },
    signIn: noop,
    requestEmailLink: noop,
    signInWithEmailLink: noop,
    signOut: noop,
    signOutEverywhere: noop,
    listIdentities: () => Promise.resolve([]),
    prepareLink: noop,
    linkProvider: noop,
    unlinkProvider: () => Promise.resolve([]),
    createSeparateAccount: noop,
    getFreshToken: () => Promise.resolve(null),
  };
}

function hostedSpaceEngine() {
  return syncEngineDouble({
    watch: watchRows((query: Sql<unknown>) => {
      let rows: readonly Record<string, unknown>[] = [];
      if (query.sql.includes('FROM spaces_open_sessions')) {
        rows = [{ space_id: SPACE_ID }];
      } else if (/\bFROM\s+spaces\b/.test(query.sql)) {
        rows = [
          {
            id: SPACE_ID,
            title: 'Hosted Space',
            host_id: USER_ID,
            created_at: '2026-12-08T00:00:00.000Z',
            ended_at: null,
            visibility: 'private',
            host_account_id: USER_ID,
            host_member_id: USER_ID,
          },
        ];
      }
      return {
        rows: () => rows,
        hydrated: () => true,
        subscribe: () => () => undefined,
      };
    }),
    mutationFeedback: () => answeredEmpty(),
    subscribeQuery: settledQuerySubscription,
    status: {
      getSnapshot: () => ({
        ...INITIAL_SYNC_STATUS,
        hasEverSynced: true,
        online: true,
      }),
      subscribe: () => () => undefined,
    },
  });
}

function hostedStorageStore(): SecureStorageStore {
  return new SecureStorageStore({
    getItem: (key) => {
      if (key === LAST_LOCAL_ACCOUNT_ID_KEY) return Promise.resolve(USER_ID);
      if (key === DEVICE_ID_KEY) return Promise.resolve(DEVICE_ID);
      return Promise.resolve(null);
    },
    setItem: () => Promise.resolve(),
    deleteItem: () => Promise.resolve(),
  });
}

function HostedSpaceProviders(props: {
  readonly registry: GameRegistrySource;
  readonly onTransport: () => void;
  readonly children: JSX.Element;
}): JSX.Element {
  const time = createHarnessClock();
  const store = hostedStorageStore();
  const engine = hostedSpaceEngine();
  return (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <IdProvider createId={() => 'client-id-1'} random={() => 0.5}>
        <LoggerProvider
          value={createLogger({ name: 'test', now: time.clock.now })}
        >
          <KvProvider value={new KvImplInMemory()}>
            <AppLifecycleProvider value={ALWAYS_ON_LIFECYCLE}>
              <SecureStorageStoreProvider value={store}>
                <ConfigServiceProvider
                  value={{ getApiUrl: () => 'https://api.example' }}
                >
                  <AuthClientProvider port={stubAuthPort()}>
                    <SyncEngineProvider value={engine}>
                      <RoomTransportFactoryProvider
                        createTransport={() => {
                          props.onTransport();
                          return stubTransport();
                        }}
                      >
                        <AppGamesProvider registry={props.registry}>
                          {props.children}
                        </AppGamesProvider>
                      </RoomTransportFactoryProvider>
                    </SyncEngineProvider>
                  </AuthClientProvider>
                </ConfigServiceProvider>
              </SecureStorageStoreProvider>
            </AppLifecycleProvider>
          </KvProvider>
        </LoggerProvider>
      </IdProvider>
    </ClockProvider>
  );
}

function mountHostedSpace(registry: GameRegistrySource) {
  const errors: unknown[] = [];
  let openedRoom = false;
  let transportCreations = 0;

  function RoomProbe(): JSX.Element {
    const entry = useSpaceOpenRoomEntry(() => SPACE_ID);
    createEffect(entry, (current) => {
      if (current !== null) openedRoom = true;
    });
    return null;
  }

  const view = render(() => (
    <Errored
      fallback={(error) => {
        errors.push(error());
        return <div data-testid="crashed">{String(error())}</div>;
      }}
    >
      <HostedSpaceProviders
        registry={registry}
        onTransport={() => {
          transportCreations += 1;
        }}
      >
        <SpaceOpenRoomsProvider>
          <RoomProbe />
        </SpaceOpenRoomsProvider>
      </HostedSpaceProviders>
    </Errored>
  ));

  return {
    errors,
    openedRoom: () => openedRoom,
    transportCreations: () => transportCreations,
    unmount: () => view.unmount(),
  };
}

async function flushAsync(turns = 12): Promise<void> {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

test('hosted open space waits for deferred SpaceModule instead of crashing on boot', async () => {
  const deferred = Promise.withResolvers<GameRegistry>();
  let loadCalls = 0;
  const registry = createDeferredGameRegistry(() => {
    loadCalls += 1;
    return deferred.promise;
  });

  const mounted = mountHostedSpace(registry);
  await flushAsync();
  expect(mounted.errors).toEqual([]);
  expect(loadCalls).toBe(1);
  expect(mounted.openedRoom()).toBe(false);

  deferred.resolve({ games: [stubGame], clients: [] });
  await flushAsync();

  expect(mounted.errors).toEqual([]);
  expect(mounted.transportCreations()).toBeGreaterThanOrEqual(1);
  expect(mounted.openedRoom()).toBe(true);
  mounted.unmount();
});

test('eager empty game registry opens space without blocking', async () => {
  const mounted = mountHostedSpace({ games: [], clients: [] });
  await flushAsync();
  expect(mounted.errors).toEqual([]);
  expect(mounted.transportCreations()).toBeGreaterThanOrEqual(1);
  expect(mounted.openedRoom()).toBe(true);
  mounted.unmount();
});
