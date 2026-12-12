import { afterEach, expect, mock, test } from 'bun:test';
import { AuthClientProvider } from '@libs/auth-client-ts/auth-client-provider';
import { ConfigServiceProvider } from '@libs/auth-client-ts/config-service-context';
import { GamesMainMenu } from '@libs/spaces-client-ts/games-main-menu';
import { GamesRegistryProvider } from '@libs/spaces-client-ts/games-registry-context';
import {
  SPACE_RECENT_ACTIONS_TEST_ID,
  spaceRecentActionTestId,
} from '@libs/spaces-client-ts/space-home-actions';
import { SpaceHomeScreenView } from '@libs/spaces-client-ts/space-home-screen-view';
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
import {
  GameScreenProvider,
  useVisitedGameScreen,
} from '@libs/spaces-client-ts/use-game-screen';
import type { StoredBrowse } from '@libs/spaces-client-ts/use-offline-game-browse';
import type {
  GameClientAction,
  GameClientDefinition,
} from '@libs/spaces-shared-ts/game';
import {
  GAME_HOME_SCREEN,
  GamesRoomAttr,
  type SelectedGameId,
  SelectGame,
  ShowGameScreen,
} from '@libs/spaces-shared-ts/games';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { OriginAvailabilityProvider } from '@pkgs/http-client-client-ts/solid';
import { createAlwaysAvailableOrigin } from '@pkgs/http-client-shared-ts/origin-availability';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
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

type Viewpoint = 'host' | 'guest';

function chrome(role: Viewpoint): SpaceScreenChromeValue {
  return {
    spaceId: SPACE_ID,
    spaceName: 'Friday game night',
    title: 'Friday game night',
    runsRoom: role === 'host',
    hostName: 'avery',
    people: [
      { id: USER_ID, kind: 'person', name: 'avery', host: true, you: true },
    ],
    hostOffline: false,
    status: 'ready',
    onBack: noop,
    backLabel: undefined,
    onMembers: noop,
    onSettings: role === 'host' ? noop : undefined,
    onMinimize: noop,
    onLeave: noop,
    onStop: role === 'host' ? noop : undefined,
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

function DummyGameScreen(props: {
  readonly id: string;
  readonly onBackToGames: () => void;
}): JSX.Element {
  const nav = useVisitedGameScreen();
  return (
    <div data-testid={`opened-${props.id}-${nav.screen()}`}>
      <button
        type="button"
        data-testid="dummy-open-puzzles"
        onClick={() => nav.show('puzzle-library')}
      >
        Solve puzzles
      </button>
      <button
        type="button"
        data-testid="dummy-back-to-games"
        onClick={props.onBackToGames}
      >
        Back to games
      </button>
    </div>
  );
}

function makeGame(input: {
  readonly id: string;
  readonly title: string;
  readonly motif: string;
  readonly players?: number;
  readonly bots: boolean;
  readonly family?: string;
  readonly mode?: { readonly game: string; readonly name: string };
  readonly actions: readonly GameClientAction[];
}): GameClientDefinition {
  return {
    id: input.id,
    title: input.title,
    motif: input.motif,
    bots: input.bots,
    actions: input.actions,
    ...(input.players === undefined ? {} : { players: input.players }),
    ...(input.family === undefined ? {} : { family: input.family }),
    ...(input.mode === undefined ? {} : { mode: input.mode }),
    MainMenu: (props) => (
      <GameScreenProvider game={input.id}>
        <DummyGameScreen id={input.id} onBackToGames={props.onBackToGames} />
      </GameScreenProvider>
    ),
  };
}

const SAMPLE_GAMES: readonly GameClientDefinition[] = [
  makeGame({
    id: 'example-board',
    title: 'Board Tactics',
    players: 2,
    bots: true,
    motif: 'checkered',
    actions: [
      { kind: 'puzzles', screen: 'puzzle', featured: true },
      { kind: 'matchmaking', screen: 'matchmaking', featured: true },
      { kind: 'vs-bot', screen: 'vs-bot' },
      { kind: 'vs-human', screen: 'vs-human' },
    ],
  }),
  makeGame({
    id: 'example-race',
    title: 'Neon Trails Duel',
    players: 2,
    bots: true,
    motif: 'trails',
    family: 'example-race',
    mode: { game: 'Neon Trails', name: 'Duel' },
    actions: [
      { kind: 'matchmaking', screen: 'matchmaking', featured: true },
      { kind: 'vs-bot', screen: 'vs-bot' },
      { kind: 'vs-human', screen: 'vs-human' },
    ],
  }),
  makeGame({
    id: 'example-puzzle',
    title: 'Path Finder',
    players: 1,
    bots: false,
    motif: 'paths',
    actions: [
      { kind: 'puzzle-packs', screen: 'puzzle-library', featured: true },
    ],
  }),
];

async function openHostSpaceRoom(options: { readonly synced?: boolean } = {}) {
  let synced = options.synced ?? true;
  const base = await openSpaceRoom(SPACE_ID);
  const baseSnapshot = base.state.read.bind(base);
  const baseSubscribe = base.state.watch.bind(base);
  const baseDispatch = base.command.bind(base);
  let selected: SelectedGameId = null;
  let shownScreen = GAME_HOME_SCREEN;
  const listeners = new Set<() => void>();
  const watch = (listener: () => void) => {
      const unsub = baseSubscribe(listener);
      listeners.add(listener);
      return () => {
        unsub();
        listeners.delete(listener);
      };
    };
  return Object.assign(base, {
    sync: () => {
      synced = true;
      for (const listener of listeners) listener();
    },
    state:readable(() => ({
      ...baseSnapshot(),
      ...GamesRoomAttr.selected(selected),
      ...GamesRoomAttr.screen(shownScreen),

    }),watch),
    status:readable(()=>({...OFFLINE_STATUS,isSynced:synced,isConnected:synced}),watch),
    command: (payload: Parameters<typeof base.command>[0]) => {
      if (SelectGame.is(payload)) {
        const prev = selected;
        selected = payload.payload.game;
        if (prev !== null && prev !== selected) shownScreen = GAME_HOME_SCREEN;
        for (const listener of listeners) listener();
        return;
      }
      if (ShowGameScreen.is(payload)) {
        shownScreen = payload.payload.screen;
        for (const listener of listeners) listener();
        return;
      }
      baseDispatch(payload);
    },
  });
}

function createBrowse(): StoredBrowse {
  const [local, setLocal] = createSignal<ReturnType<StoredBrowse['local']>>({
    kind: 'room',
  });
  return {
    local,
    ready: () => true,
    choose: (next) => setLocal(next),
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

function createHostEngine(): SyncEngine {
  return syncEngineDouble({
    watch: watchRows((query) => {
      const rows = /\bFROM\s+spaces\b/.test(query.sql)
        ? [
            {
              id: SPACE_ID,
              title: 'Friday game night',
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
      getSnapshot: () => ({ ...INITIAL_SYNC_STATUS, online: true }),
      subscribe: () => () => undefined,
    },
  });
}

function SpaceRouteShell(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <AppRouterProvider documentHistory={false}>
      <SpacesNavProvider>
        <GamesRegistryProvider value={SAMPLE_GAMES}>
          <SpaceSessionUiProvider
            value={{
              spaceId: SPACE_ID,
              onRequestStop: noop,
              onRequestLeave: noop,
              onPressHome: noop,
            }}
          >
            <SpaceScreenChromeValueProvider value={chrome('host')}>
              <SpaceScreenFrame>{props.children}</SpaceScreenFrame>
            </SpaceScreenChromeValueProvider>
          </SpaceSessionUiProvider>
        </GamesRegistryProvider>
      </SpacesNavProvider>
    </AppRouterProvider>
  );
}

function SpaceActionsTestTree(props: {
  readonly time: ReturnType<typeof createHarnessClock>;
  readonly kv: KvImplInMemory;
  readonly store: SecureStorageStore;
  readonly engine: SyncEngine;
  readonly room: Awaited<ReturnType<typeof openHostSpaceRoom>>;
  readonly Router: ReturnType<typeof createRouter>;
}): JSX.Element {
  return (
    <ClockProvider clock={props.time.clock} timers={props.time.timers}>
      <ThemeProvider fixedLayout={{ width: 1280, height: 800 }}>
        <SurfaceStackProvider>
          <IdProvider createId={() => USER_ID} random={() => 0.5}>
            <LoggerProvider
              value={createLogger({ name: 'test', now: props.time.clock.now })}
            >
              <KvProvider value={props.kv}>
                <ConfigServiceProvider
                  value={{ getApiUrl: () => 'https://api.example' }}
                >
                  <SecureStorageStoreProvider value={props.store}>
                    <AuthClientProvider port={stubAuthPort()}>
                      <OriginAvailabilityProvider
                        value={createAlwaysAvailableOrigin()}
                      >
                        <SyncEngineProvider value={props.engine}>
                          <SpaceOpenRoomsStoreProvider>
                            <HeldRoom room={props.room} />
                            <SpaceRoomProvider spaceId={SPACE_ID}>
                              <props.Router>
                                {(route) => (
                                  <SpaceRouteShell>
                                    {route.children}
                                  </SpaceRouteShell>
                                )}
                              </props.Router>
                            </SpaceRoomProvider>
                          </SpaceOpenRoomsStoreProvider>
                        </SyncEngineProvider>
                      </OriginAvailabilityProvider>
                    </AuthClientProvider>
                  </SecureStorageStoreProvider>
                </ConfigServiceProvider>
              </KvProvider>
            </LoggerProvider>
          </IdProvider>
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  );
}

async function mountMenu(args: {
  readonly kv: KvImplInMemory;
  readonly synced?: boolean;
}) {
  const time = createHarnessClock();
  const room = await openHostSpaceRoom(
    args.synced === undefined ? {} : { synced: args.synced }
  );
  const engine = createHostEngine();
  const store = new SecureStorageStore({
    getItem: () => Promise.resolve(USER_ID),
    setItem: () => Promise.resolve(),
    deleteItem: () => Promise.resolve(),
  });
  const Router = createSpaceRouter(createBrowse());

  const mounted = renderWithI18n(() => (
    <SpaceActionsTestTree
      time={time}
      kv={args.kv}
      store={store}
      engine={engine}
      room={room}
      Router={Router}
    />
  ));

  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
  flush();
  await waitFor(() =>
    expect(
      screen
        .getByTestId(Handles.gameMenu('example-board'))
        .getAttribute('aria-disabled')
    ).not.toBe('true')
  );

  return { ...mounted, room };
}

test('space home shows Quick actions for puzzles and matchmaking and launches them directly', async () => {
  const kv = new KvImplInMemory();
  const { room } = await mountMenu({ kv });

  expect(screen.getByText('Quick actions')).toBeTruthy();
  expect(screen.getByText('Play Board Tactics puzzles')).toBeTruthy();
  expect(screen.getByText('Board Tactics matchmaking')).toBeTruthy();
  expect(screen.getByText('Neon Trails matchmaking')).toBeTruthy();

  fireEvent.click(screen.getByText('Play Board Tactics puzzles'));

  await waitFor(() => {
    expect(GamesRoomAttr.selected.from(room.state.read())).toBe(
      'example-board'
    );
    expect(GamesRoomAttr.screen.from(room.state.read())).toBe('puzzle');
  });
});

test('visiting a game action records it under Recent actions and persists across remounts', async () => {
  const kv = new KvImplInMemory();
  const first = await mountMenu({ kv });

  fireEvent.click(screen.getByTestId(Handles.gameMenu('example-puzzle')));
  await waitFor(() => {
    expect(screen.getByTestId('dummy-open-puzzles')).toBeTruthy();
  });
  fireEvent.click(screen.getByTestId('dummy-open-puzzles'));
  await waitFor(() => {
    expect(
      screen.getByTestId('opened-example-puzzle-puzzle-library')
    ).toBeTruthy();
  });
  fireEvent.click(screen.getByTestId('dummy-back-to-games'));

  await waitFor(() => {
    expect(screen.getByText('Recent actions')).toBeTruthy();
  });

  first.unmount();

  const second = await mountMenu({ kv });
  await waitFor(() => {
    expect(screen.getByText('Recent actions')).toBeTruthy();
  });

  const recentSection = screen.getByTestId(SPACE_RECENT_ACTIONS_TEST_ID);
  expect(recentSection.textContent).toContain('Play Path Finder puzzles');

  const recentButton = screen.getByTestId(
    spaceRecentActionTestId('example-puzzle', 'puzzle-library')
  );
  fireEvent.click(recentButton);

  await waitFor(() => {
    expect(GamesRoomAttr.selected.from(second.room.state.read())).toBe(
      'example-puzzle'
    );
    expect(GamesRoomAttr.screen.from(second.room.state.read())).toBe(
      'puzzle-library'
    );
  });
});

// regression: host-game-tap-before-room-syncs
test('a game tapped before the room syncs opens at once and reaches the room once it syncs', async () => {
  const { room } = await mountMenu({ kv: new KvImplInMemory(), synced: false });

  fireEvent.click(screen.getByTestId(Handles.gameMenu('example-puzzle')));
  await waitFor(() => {
    expect(screen.getByTestId('dummy-open-puzzles')).toBeTruthy();
  });
  expect(GamesRoomAttr.selected.from(room.state.read())).toBeNull();

  room.sync();
  await waitFor(() => {
    expect(GamesRoomAttr.selected.from(room.state.read())).toBe(
      'example-puzzle'
    );
  });
  expect(screen.getByTestId('dummy-open-puzzles')).toBeTruthy();
});

test('a guest does not see host Quick actions or Recent actions', () => {
  const time = createHarnessClock();
  const onSelectGame = mock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 1280, height: 800 }}>
        <SurfaceStackProvider>
          <SpaceScreenChromeValueProvider value={chrome('guest')}>
            <SpaceScreenFrame>
              <SpaceHomeScreenView
                games={SAMPLE_GAMES}
                can={{
                  chooseGame: false,
                  setUpGame: false,
                  managePeople: false,
                }}
                onSelectGame={onSelectGame}
              />
            </SpaceScreenFrame>
          </SpaceScreenChromeValueProvider>
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));

  expect(screen.queryByText('Quick actions')).toBeNull();
  expect(screen.queryByText('Recent actions')).toBeNull();
});
