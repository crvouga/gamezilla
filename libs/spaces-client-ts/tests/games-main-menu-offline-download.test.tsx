import { afterEach, expect, test } from 'bun:test';
import { AuthClientProvider } from '@libs/auth-client-ts/auth-client-provider';
import { ConfigServiceProvider } from '@libs/auth-client-ts/config-service-context';
import { GamesMainMenu } from '@libs/spaces-client-ts/games-main-menu';
import { GamesRegistryProvider } from '@libs/spaces-client-ts/games-registry-context';
import {
  SpaceOpenRoomsStoreProvider,
  useSpaceOpenRoomsRegistry,
} from '@libs/spaces-client-ts/space-open-rooms-store';
import { SpaceRoomProvider } from '@libs/spaces-client-ts/space-room-context';
import {
  type SpaceScreenChromeValue,
  SpaceScreenChromeValueProvider,
} from '@libs/spaces-client-ts/space-screen-chrome';
import { SpaceScreenFrame } from '@libs/spaces-client-ts/space-screen-frame';
import { SpaceSessionUiProvider } from '@libs/spaces-client-ts/space-session-ui-context';
import { SpacesNavProvider } from '@libs/spaces-client-ts/spaces-nav-context';
import type { StoredBrowse } from '@libs/spaces-client-ts/use-offline-game-browse';
import type { GameClientDefinition } from '@libs/spaces-shared-ts/game';
import {
  GamesRoomAttr,
  type SelectedGameId,
  SelectGame,
} from '@libs/spaces-shared-ts/games';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { OriginAvailabilityProvider } from '@pkgs/http-client-client-ts/solid';
import {
  createAlwaysAvailableOrigin,
  type OriginAvailability,
  type OriginAvailabilityPhase,
} from '@pkgs/http-client-shared-ts/origin-availability';
import { LoggerProvider } from '@pkgs/logger-client-ts/solid';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { readable, OFFLINE_STATUS } from '@pkgs/room-root-client-ts/room-client';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { AppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { createRouter, memoryHistory } from '@solidjs/router';
import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import {
  type ComponentProps,
  createEffect,
  createSignal,
  Errored,
  flush,
} from 'solid-js';
import { openSpaceRoom } from './open-space-room';
import {
  answeredEmpty,
  settledQuerySubscription,
  syncEngineDouble,
  watchRows,
} from './sync-engine-double';

afterEach(cleanup);

const SPACE_ID = '33333333-3333-4333-8333-333333333333';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const noop = (): void => undefined;

function stubAuthPort(): ComponentProps<typeof AuthClientProvider>['port'] {
  const resolve = () => Promise.resolve();
  return {
    provider: 'test',
    session: {
      getSnapshot: () => ({ isHydrated: true, session: null, error: null }),
      subscribe: () => () => undefined,
      refresh: resolve,
    },
    signIn: resolve,
    requestEmailLink: resolve,
    signInWithEmailLink: resolve,
    signOut: resolve,
    signOutEverywhere: resolve,
    listIdentities: () => Promise.resolve([]),
    prepareLink: resolve,
    linkProvider: resolve,
    unlinkProvider: () => Promise.resolve([]),
    createSeparateAccount: resolve,
    getFreshToken: () => Promise.resolve(null),
  };
}

function createOriginDouble(initial: OriginAvailabilityPhase): {
  readonly availability: OriginAvailability;
  readonly setPhase: (phase: OriginAvailabilityPhase) => void;
} {
  let phase = initial;
  const listeners = new Set<() => void>();
  const base = createAlwaysAvailableOrigin();
  return {
    availability: {
      ...base,
      getSnapshot: () => ({ phase, lastLatencyMs: null, healthUrl: '' }),
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    setPhase: (next) => {
      phase = next;
      for (const listener of listeners) listener();
    },
  };
}

function createBrowse(): {
  readonly browse: StoredBrowse;
  readonly current: () => ReturnType<StoredBrowse['local']>;
} {
  const [local, setLocal] = createSignal<ReturnType<StoredBrowse['local']>>({
    kind: 'room',
  });
  return {
    browse: {
      local,
      ready: () => true,
      choose: (choice) => setLocal(choice),
    },
    current: local,
  };
}

function chrome(): SpaceScreenChromeValue {
  return {
    spaceId: SPACE_ID,
    spaceName: 'crvouga’s space',
    title: 'crvouga’s space',
    runsRoom: true,
    hostName: 'crvouga',
    people: [
      { id: USER_ID, kind: 'person', name: 'crvouga', host: true, you: true },
    ],
    hostOffline: false,
    status: 'ready',
    onBack: noop,
    backLabel: undefined,
    onMembers: noop,
    onSettings: noop,
    onMinimize: noop,
    onLeave: noop,
    onStop: noop,
    onPersonAction: noop,
    personCapabilities: [],
    testIds: {
      back: Handles.spaceBackToSpaces,
      title: Handles.spaceTitle,
      people: Handles.spaceMembersButton,
      settings: Handles.spaceSettings,
      minimize: Handles.spaceClose,
      leave: Handles.spaceLeave,
      stop: Handles.spaceStop,
    },
  };
}

async function openHostSpaceRoom() {
  const base = await openSpaceRoom(SPACE_ID);
  const baseSnapshot = base.state.read.bind(base);
  const baseSubscribe = base.state.watch.bind(base);
  const baseDispatch = base.command.bind(base);
  let selected: SelectedGameId = null;
  let synced = true;
  const selections: SelectedGameId[] = [];
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of listeners) listener();
  };
  const watch = (listener: () => void) => {
      const unsub = baseSubscribe(listener);
      listeners.add(listener);
      return () => {
        unsub();
        listeners.delete(listener);
      };
    };
  return Object.assign(base, {
    selections,
    setSynced: (next: boolean) => {
      synced = next;
      notify();
    },
    state:readable(() => ({
      ...baseSnapshot(),

      ...GamesRoomAttr.selected(selected),
    }),watch),
    status:readable(()=>({...OFFLINE_STATUS,isSynced:synced,isConnected:synced}),watch),
    command: (payload: Parameters<typeof base.command>[0]) => {
      if (SelectGame.is(payload)) {
        selected = payload.payload.game;
        selections.push(selected);
        notify();
        return;
      }
      baseDispatch(payload);
    },
  });
}

function createSpaceEngine(initialOnline: boolean) {
  let online = initialOnline;
  const listeners = new Set<Parameters<SyncEngine['status']['subscribe']>[0]>();
  const snapshot = () => ({ ...INITIAL_SYNC_STATUS, online });
  const engine = syncEngineDouble({
    watch: watchRows((query) => {
      const rows = /\bFROM\s+spaces\b/.test(query.sql)
        ? [
            {
              id: SPACE_ID,
              title: 'crvouga’s space',
              host_id: USER_ID,
              host_account_id: USER_ID,
              host_member_id: USER_ID,
              ended_at: null,
              deleted_at: null,
              is_open: 1,
              is_member: 1,
            },
          ]
        : [];
      return {
        rows: () => rows,
        hydrated: () => true,
        subscribe: () => () => undefined,
      };
    }),
    mutationFeedback: () => answeredEmpty(),
    subscribeQuery: settledQuerySubscription,
    status: {
      getSnapshot: snapshot,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  });
  return {
    engine,
    setOnline: (next: boolean) => {
      online = next;
      const current = snapshot();
      for (const listener of listeners) listener(current);
    },
  };
}

function HeldRoom(props: {
  readonly room: Awaited<ReturnType<typeof openHostSpaceRoom>>;
}): JSX.Element {
  const setEntry = useSpaceOpenRoomsRegistry();
  createEffect(
    () => props.room,
    (room) => {
      setEntry(SPACE_ID, {
        room,
        admitted: true,
        clientId: 'this-device',
        isCurrent: () => true,
      });
      return () => setEntry(SPACE_ID, null);
    }
  );
  return null;
}

function SpaceRouteProviders(props: {
  readonly game: GameClientDefinition;
  readonly outerErrors: unknown[];
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <AppRouterProvider documentHistory={false}>
      <SpacesNavProvider>
        <GamesRegistryProvider value={[props.game]}>
          <SpaceSessionUiProvider
            value={{
              spaceId: SPACE_ID,
              onRequestStop: noop,
              onRequestLeave: noop,
              onPressHome: noop,
            }}
          >
            <SpaceScreenChromeValueProvider value={chrome()}>
              <Errored
                fallback={(error) => {
                  const err = error();
                  props.outerErrors.push(err);
                  return (
                    <div data-testid="root-crash">
                      {err instanceof Error ? err.message : String(err)}
                    </div>
                  );
                }}
              >
                <SpaceScreenFrame>{props.children}</SpaceScreenFrame>
              </Errored>
            </SpaceScreenChromeValueProvider>
          </SpaceSessionUiProvider>
        </GamesRegistryProvider>
      </SpacesNavProvider>
    </AppRouterProvider>
  );
}

function SpaceTestTree(props: {
  readonly time: ReturnType<typeof createHarnessClock>;
  readonly store: SecureStorageStore;
  readonly origin: OriginAvailability;
  readonly engine: SyncEngine;
  readonly room: Awaited<ReturnType<typeof openHostSpaceRoom>>;
  readonly game: GameClientDefinition;
  readonly outerErrors: unknown[];
  readonly Router: ReturnType<typeof createRouter>;
}): JSX.Element {
  return (
    <ClockProvider clock={props.time.clock} timers={props.time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SurfaceStackProvider>
          <IdProvider createId={() => USER_ID} random={() => 0.5}>
            <LoggerProvider
              value={createLogger({ name: 'test', now: props.time.clock.now })}
            >
              <ConfigServiceProvider
                value={{ getApiUrl: () => 'https://api.example' }}
              >
                <SecureStorageStoreProvider value={props.store}>
                  <AuthClientProvider port={stubAuthPort()}>
                    <OriginAvailabilityProvider value={props.origin}>
                      <SyncEngineProvider value={props.engine}>
                        <SpaceOpenRoomsStoreProvider>
                          <HeldRoom room={props.room} />
                          <SpaceRoomProvider spaceId={SPACE_ID}>
                            <props.Router>
                              {(route) => (
                                <SpaceRouteProviders
                                  game={props.game}
                                  outerErrors={props.outerErrors}
                                >
                                  {route.children}
                                </SpaceRouteProviders>
                              )}
                            </props.Router>
                          </SpaceRoomProvider>
                        </SpaceOpenRoomsStoreProvider>
                      </SyncEngineProvider>
                    </OriginAvailabilityProvider>
                  </AuthClientProvider>
                </SecureStorageStoreProvider>
              </ConfigServiceProvider>
            </LoggerProvider>
          </IdProvider>
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  );
}

const GAME_ID = 'crate-puzzle';

function createSpaceRouter(browse: StoredBrowse) {
  const history = memoryHistory();
  history.set({ value: `/space/${SPACE_ID}` });
  return createRouter({
    routes: [
      {
        path: '/space/:id',
        component: () => <GamesMainMenu browse={browse} />,
      },
    ],
    history: {
      get: history.get,
      set: history.set,
      init: history.listen,
      utils: { go: history.go },
    },
  });
}

async function mountSpaceGames(options: {
  readonly online: boolean;
  readonly originPhase?: OriginAvailabilityPhase;
  readonly game: GameClientDefinition;
}) {
  const time = createHarnessClock();
  const origin = createOriginDouble(options.originPhase ?? 'available');
  const sync = createSpaceEngine(options.online);
  const browseState = createBrowse();
  const outerErrors: unknown[] = [];
  const room = await openHostSpaceRoom();
  const store = new SecureStorageStore({
    getItem: () => Promise.resolve(USER_ID),
    setItem: () => Promise.resolve(),
    deleteItem: () => Promise.resolve(),
  });
  const Router = createSpaceRouter(browseState.browse);

  const view = renderWithI18n(() => (
    <SpaceTestTree
      time={time}
      store={store}
      origin={origin.availability}
      engine={sync.engine}
      room={room}
      game={options.game}
      outerErrors={outerErrors}
      Router={Router}
    />
  ));
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
  flush();
  await waitFor(() =>
    expect(
      screen
        .getByTestId(Handles.gameMenu(GAME_ID))
        .getAttribute('aria-disabled')
    ).not.toBe('true')
  );

  return {
    view,
    room,
    outerErrors,
    browse: browseState.current,
    setOnline: sync.setOnline,
    setOriginPhase: origin.setPhase,
  };
}

function deferredGame(
  load: () => Promise<{ readonly Menu: () => JSX.Element }>
): GameClientDefinition {
  const Menu = deferredComponent(load, 'Menu');
  return {
    id: GAME_ID,
    title: 'Crate Puzzle',
    caption: 'Push every crate onto a goal',
    players: 1,
    bots: false,
    motif: 'crates',
    MainMenu: () => <Menu />,
  };
}

test('an offline game module download failure stays inside the space and returns to games cleanly', async () => {
  const game = deferredGame(() =>
    Promise.reject(
      new Error(
        'Unable to preload CSS for https://app.example/assets/direction-pad-ZtL8uR6k.css'
      )
    )
  );
  const mounted = await mountSpaceGames({ online: false, game });

  fireEvent.click(screen.getByTestId(Handles.gameMenu(GAME_ID)));

  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Back to games' })).toBeTruthy()
  );
  expect(mounted.outerErrors).toEqual([]);
  expect(screen.queryByTestId('root-crash')).toBeNull();
  expect(screen.getByTestId(Handles.spaceClose)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Back to games' }));
  await waitFor(() =>
    expect(screen.getByTestId(Handles.gameMenu(GAME_ID))).toBeTruthy()
  );
  expect(mounted.browse()).toEqual({ kind: 'list' });
});

test('retrying an offline module import failure opens the game once connected without crashing', async () => {
  let fail = true;
  const game = deferredGame(() =>
    fail
      ? Promise.reject(new TypeError('Importing a module script failed.'))
      : Promise.resolve({
          Menu: () => <div data-testid="game-ready">Game ready</div>,
        })
  );
  const mounted = await mountSpaceGames({
    online: true,
    originPhase: 'unavailable',
    game,
  });

  fireEvent.click(screen.getByTestId(Handles.gameMenu(GAME_ID)));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  );
  expect(mounted.outerErrors).toEqual([]);

  fail = false;
  mounted.setOriginPhase('available');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

  await waitFor(() => expect(screen.getByTestId('game-ready')).toBeTruthy());
  expect(mounted.outerErrors).toEqual([]);
});

test('online module download failures and ordinary errors still reach the root boundary', async () => {
  const onlineDownloadFail = deferredGame(() =>
    Promise.reject(new TypeError('Importing a module script failed.'))
  );
  const first = await mountSpaceGames({
    online: true,
    originPhase: 'available',
    game: onlineDownloadFail,
  });
  fireEvent.click(screen.getByTestId(Handles.gameMenu(GAME_ID)));
  await waitFor(() => expect(screen.getByTestId('root-crash')).toBeTruthy());
  expect(first.outerErrors).toHaveLength(1);
  cleanup();

  const bugFail = deferredGame(() =>
    Promise.reject(new Error('Unexpected game bug'))
  );
  const second = await mountSpaceGames({ online: false, game: bugFail });
  fireEvent.click(screen.getByTestId(Handles.gameMenu(GAME_ID)));
  await waitFor(() => expect(screen.getByTestId('root-crash')).toBeTruthy());
  expect(second.outerErrors).toHaveLength(1);
});

function readyGame(): GameClientDefinition {
  return deferredGame(() =>
    Promise.resolve({
      Menu: () => <div data-testid="game-ready">Game ready</div>,
    })
  );
}

test('a game picked before the space room syncs opens at once and reaches the room once it syncs', async () => {
  const mounted = await mountSpaceGames({
    online: true,
    game: readyGame(),
  });
  mounted.room.setSynced(false);
  flush();

  fireEvent.click(screen.getByTestId(Handles.gameMenu(GAME_ID)));

  await waitFor(() => expect(screen.getByTestId('game-ready')).toBeTruthy());
  expect(mounted.browse()).toEqual({ kind: 'game', game: GAME_ID });
  expect(mounted.room.selections).toEqual([]);

  mounted.room.setSynced(true);

  await waitFor(() => expect(mounted.room.selections).toEqual([GAME_ID]));
  await waitFor(() => expect(mounted.browse()).toEqual({ kind: 'room' }));
  expect(screen.getByTestId('game-ready')).toBeTruthy();
});

test('a game picked once the space room has synced goes straight to the room', async () => {
  const mounted = await mountSpaceGames({
    online: true,
    game: readyGame(),
  });

  fireEvent.click(screen.getByTestId(Handles.gameMenu(GAME_ID)));

  await waitFor(() => expect(screen.getByTestId('game-ready')).toBeTruthy());
  expect(mounted.room.selections).toEqual([GAME_ID]);
  expect(mounted.browse()).toEqual({ kind: 'room' });
});
