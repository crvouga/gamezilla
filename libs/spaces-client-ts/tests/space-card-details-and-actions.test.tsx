import { afterEach, expect, test } from 'bun:test';
import { ModerationProvider } from '@libs/moderation-client-ts/moderation-context';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { GamesRegistryProvider } from '@libs/spaces-client-ts/games-registry-context';
import { SpaceCardTestIds } from '@libs/spaces-client-ts/space-card-actions';
import { SpaceCardTileView } from '@libs/spaces-client-ts/space-card-tile-view';
import type {
  SpaceCardData,
  SpaceCardQuickActions,
} from '@libs/spaces-client-ts/space-card-view';
import { SpaceCardView } from '@libs/spaces-client-ts/space-card-view';
import type { SpaceOpenRoomEntry } from '@libs/spaces-client-ts/space-open-rooms-store';
import {
  SpaceOpenRoomsStoreProvider,
  useSpaceOpenRoomsRegistry,
} from '@libs/spaces-client-ts/space-open-rooms-store';
import {
  FRIEND_SPACE,
  HOSTED_SPACE,
  JOINED_SPACE,
} from '@libs/spaces-client-ts/spaces-story.example';
import { useSpaceCardData } from '@libs/spaces-client-ts/use-space-card-data';
import type { GameClientDefinition } from '@libs/spaces-shared-ts/game';
import { GamesRoomAttr } from '@libs/spaces-shared-ts/games';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  OFFLINE_STATUS,
  readable,
} from '@pkgs/room-root-client-ts/room-client';
import type { RoomActor } from '@pkgs/room-root-shared-ts/types';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { StaticAppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createEffect, flush } from 'solid-js';
import { openSpaceRoom } from './open-space-room';
import {
  answeredEmpty,
  settledQuerySubscription,
  syncEngineDouble,
  watchRows,
} from './sync-engine-double';

afterEach(cleanup);

const NOW_MS = Date.parse('2026-12-09T06:00:00.000Z');
const TWELVE_MINUTES_AGO = '2026-12-09T05:48:00.000Z';
const HOST = '5a1e0000-0000-4000-8000-000000000001';
const GUEST = '5a1e0000-0000-4000-8000-000000000002';
const OUTSIDER = '5a1e0000-0000-4000-8000-000000000003';
const SPACE = '5bace000-0000-4000-8000-000000000099';

const NAMES: Readonly<Record<string, string>> = {
  [HOST]: 'avery',
  [GUEST]: 'robin_42',
  [OUTSIDER]: 'sam',
};

const GAMES: readonly GameClientDefinition[] = [
  {
    id: 'example-puzzle',
    title: 'Path Puzzles',
    bots: false,
    motif: 'paths',
    MainMenu: () => null,
  },
  {
    id: 'example-board-hill',
    title: 'Board Arena: Hill',
    mode: { game: 'Board Arena', name: 'Hill' },
    bots: true,
    motif: 'walls',
    MainMenu: () => null,
  },
];

type Room = SpaceOpenRoomEntry['room'];
type ViewerRole = 'host' | 'guest' | 'outsider';

function roomWith(args: {
  readonly roster: readonly RoomActor[];
  readonly joined: readonly string[];
  readonly selectedGame: string | null;
}): Promise<Room> {
  const state = {
    ...GamesRoomAttr.selected(args.selectedGame),
    ...SpaceMembersRoomAttr.seats(
      Object.fromEntries(
        args.joined.map((id) => [id, { joinedAt: TWELVE_MINUTES_AGO }])
      )
    ),
  };
  return openSpaceRoom(SPACE, {
    state: readable(
      () => state,
      () => () => {}
    ),
    roster: readable(
      () => args.roster,
      () => () => {}
    ),
    status: readable(
      () => ({
        ...OFFLINE_STATUS,
        isConnected: true,
        isSynced: true,
        hasRoster: true,
      }),
      () => () => {}
    ),
  });
}

function profileRows(query: Sql<unknown>): readonly Record<string, unknown>[] {
  const id = query.values.find((value) => typeof value === 'string');
  const username = typeof id === 'string' ? NAMES[id] : undefined;
  return username === undefined
    ? []
    : [{ id, username, avatar_config: null, account_kind: null }];
}

function localRows(
  query: Sql<unknown>,
  viewerRole: ViewerRole
): readonly Record<string, unknown>[] {
  if (/FROM spaces AS s\s+INNER JOIN profile/.test(query.sql))
    return [{ username: NAMES[HOST] }];
  if (/FROM spaces\b/.test(query.sql))
    return [
      {
        id: SPACE,
        title: 'avery’s space',
        host_id: null,
        created_at: TWELVE_MINUTES_AGO,
        stopped_at: null,
        visibility: 'public',
        host_account_id: null,
        host_member_id: HOST,
        is_open: viewerRole === 'host' ? 1 : 0,
        is_member: viewerRole === 'outsider' ? 0 : 1,
      },
    ];
  if (/FROM profile\b/.test(query.sql)) return profileRows(query);
  return [];
}

function localData(viewerRole: ViewerRole): SyncEngine {
  return syncEngineDouble({
    watch: watchRows((query: Sql<unknown>) => ({
      rows: () => localRows(query, viewerRole),
      hydrated: () => true,
      subscribe: () => () => undefined,
    })),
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

function HeldRoom(props: { readonly room: Room | null }): JSX.Element {
  const setEntry = useSpaceOpenRoomsRegistry();
  createEffect(
    () => props.room,
    (room) => {
      if (room === null) return undefined;
      setEntry(SPACE, {
        room,
        admitted: true,
        clientId: 'this-device',
        isCurrent: () => true,
      });
      return () => setEntry(SPACE, null);
    }
  );
  return null;
}

async function mountCard(
  ui: () => JSX.Element,
  size: { width: number; height: number }
): Promise<HTMLElement> {
  const time = createHarnessClock({ startMs: NOW_MS });
  const { container } = renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={size}>
        <SurfaceStackProvider>{ui()}</SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
  flush();
  return container;
}

async function mountLiveTile(args: {
  readonly viewer: string;
  readonly role: ViewerRole;
  readonly room: Room | null;
  readonly actions?: SpaceCardQuickActions | undefined;
}): Promise<HTMLElement> {
  const store = new SecureStorageStore({
    getItem: () => Promise.resolve(args.viewer),
    setItem: () => Promise.resolve(),
    deleteItem: () => Promise.resolve(),
  });
  const time = createHarnessClock({ startMs: NOW_MS });
  function LiveTile(): JSX.Element {
    const space = useSpaceCardData(() => SPACE);
    return (
      <SpaceCardTileView
        space={space()}
        onOpen={() => undefined}
        actions={args.actions}
      />
    );
  }
  const { container } = renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 1280, height: 800 }}>
        <SurfaceStackProvider>
          <StaticAppRouterProvider
            router={{
              push: () => undefined,
              replace: () => undefined,
              back: () => undefined,
              canGoBack: () => false,
            }}
          >
            <IdProvider createId={() => args.viewer} random={() => 0.5}>
              <SecureStorageStoreProvider value={store}>
                <SyncEngineProvider value={localData(args.role)}>
                  <ModerationProvider rules={shippedModerationRules()}>
                    <GamesRegistryProvider value={GAMES}>
                      <SpaceOpenRoomsStoreProvider>
                        <HeldRoom room={args.room} />
                        <LiveTile />
                      </SpaceOpenRoomsStoreProvider>
                    </GamesRegistryProvider>
                  </ModerationProvider>
                </SyncEngineProvider>
              </SecureStorageStoreProvider>
            </IdProvider>
          </StaticAppRouterProvider>
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
  flush();
  return container;
}

test('a desktop space card shows the game being played, who is in it, when it started, and host quick actions', async () => {
  const room = await roomWith({
    roster: [
      { id: HOST, clientId: 'away:host-device' },
      { id: GUEST, clientId: 'guest-device' },
    ],
    joined: [GUEST],
    selectedGame: 'example-board-hill',
  });
  const stopped: string[] = [];
  const renamed: string[] = [];
  const copied: string[] = [];
  const container = await mountLiveTile({
    viewer: HOST,
    role: 'host',
    room,
    actions: {
      onStop: (id) => stopped.push(id),
      onLeave: () => undefined,
      onRename: (id) => renamed.push(id),
      onCopyLink: (id) => {
        copied.push(id);
      },
    },
  });
  expect(
    (await screen.findByTestId(SpaceCardTestIds.game(SPACE))).textContent
  ).toContain('Board Arena');
  expect(
    (await screen.findByTestId(SpaceCardTestIds.startedAt(SPACE))).textContent
  ).toContain('Started 12m ago');
  expect(container.textContent).toContain('robin_42');
  expect(screen.queryByTestId(SpaceCardTestIds.leave(SPACE))).toBeNull();

  fireEvent.click(await screen.findByTestId(SpaceCardTestIds.stop(SPACE)));
  fireEvent.click(screen.getByTestId(SpaceCardTestIds.rename(SPACE)));
  fireEvent.click(screen.getByTestId(SpaceCardTestIds.copyLink(SPACE)));
  expect(stopped).toEqual([SPACE]);
  expect(renamed).toEqual([SPACE]);
  expect(copied).toEqual([SPACE]);
});

test('a live space with no selected game omits the game tag while still showing when it started', async () => {
  const room = await roomWith({
    roster: [{ id: HOST, clientId: 'away:host-device' }],
    joined: [],
    selectedGame: null,
  });
  const container = await mountLiveTile({
    viewer: HOST,
    role: 'host',
    room,
  });
  expect(
    container.querySelector(`[data-testid="${SpaceCardTestIds.game(SPACE)}"]`)
  ).toBeNull();
  expect(
    container.querySelector(
      `[data-testid="${SpaceCardTestIds.startedAt(SPACE)}"]`
    )?.textContent
  ).toContain('Started 12m ago');
});

test('useSpaceCardData grants Leave to a joined guest and no exit action to an outsider', async () => {
  const left: string[] = [];
  await mountLiveTile({
    viewer: GUEST,
    role: 'guest',
    room: null,
    actions: {
      onStop: () => undefined,
      onLeave: (id) => left.push(id),
      onRename: () => undefined,
      onCopyLink: () => undefined,
    },
  });
  expect(screen.queryByTestId(SpaceCardTestIds.stop(SPACE))).toBeNull();
  expect(screen.queryByTestId(SpaceCardTestIds.rename(SPACE))).toBeNull();
  fireEvent.click(screen.getByTestId(SpaceCardTestIds.leave(SPACE)));
  expect(left).toEqual([SPACE]);

  cleanup();
  await mountLiveTile({
    viewer: OUTSIDER,
    role: 'outsider',
    room: null,
    actions: {
      onStop: () => undefined,
      onLeave: () => undefined,
      onRename: () => undefined,
      onCopyLink: () => undefined,
    },
  });
  expect(screen.queryByTestId(SpaceCardTestIds.stop(SPACE))).toBeNull();
  expect(screen.queryByTestId(SpaceCardTestIds.leave(SPACE))).toBeNull();
  expect(screen.queryByTestId(SpaceCardTestIds.rename(SPACE))).toBeNull();
});

test('a joined guest sees Leave and Copy link on the card, never Stop or Rename, and quick actions do not open the space', async () => {
  const left: string[] = [];
  const opened: string[] = [];
  const space: SpaceCardData = {
    ...JOINED_SPACE,
    gameTitle: 'Path Puzzles',
    startedAt: TWELVE_MINUTES_AGO,
    canStop: false,
    canLeave: true,
    canRename: false,
  };
  await mountCard(
    () => (
      <SpaceCardTileView
        space={space}
        onOpen={() => opened.push(space.spaceId)}
        actions={{
          onStop: () => undefined,
          onLeave: (id) => left.push(id),
          onRename: () => undefined,
          onCopyLink: () => undefined,
        }}
      />
    ),
    { width: 1280, height: 800 }
  );
  expect(
    screen.getByTestId(SpaceCardTestIds.game(space.spaceId)).textContent
  ).toContain('Path Puzzles');
  expect(
    screen.getByTestId(SpaceCardTestIds.startedAt(space.spaceId)).textContent
  ).toContain('Started 12m ago');
  expect(screen.queryByTestId(SpaceCardTestIds.stop(space.spaceId))).toBeNull();
  expect(
    screen.queryByTestId(SpaceCardTestIds.rename(space.spaceId))
  ).toBeNull();

  fireEvent.click(screen.getByTestId(SpaceCardTestIds.leave(space.spaceId)));
  expect(left).toEqual([space.spaceId]);
  expect(opened).toEqual([]);

  fireEvent.click(screen.getByTestId(Handles.spaceLobbyCard(space.spaceId)));
  expect(opened).toEqual([space.spaceId]);
});

test('an unjoined friend space never offers Stop, Leave, or Rename', async () => {
  const space: SpaceCardData = {
    ...FRIEND_SPACE,
    startedAt: TWELVE_MINUTES_AGO,
    canStop: false,
    canLeave: false,
    canRename: false,
  };
  await mountCard(
    () => (
      <SpaceCardTileView
        space={space}
        onOpen={() => undefined}
        actions={{
          onStop: () => undefined,
          onLeave: () => undefined,
          onRename: () => undefined,
          onCopyLink: () => undefined,
        }}
      />
    ),
    { width: 1280, height: 800 }
  );
  expect(screen.queryByTestId(SpaceCardTestIds.stop(space.spaceId))).toBeNull();
  expect(
    screen.queryByTestId(SpaceCardTestIds.leave(space.spaceId))
  ).toBeNull();
  expect(
    screen.queryByTestId(SpaceCardTestIds.rename(space.spaceId))
  ).toBeNull();
  expect(
    screen.getByTestId(SpaceCardTestIds.copyLink(space.spaceId))
  ).toBeTruthy();
});

test('on a compact screen a hosted space card shows its game, started time, and Stop in its overflow menu', async () => {
  const stopped: string[] = [];
  const opened: string[] = [];
  const hosted: SpaceCardData = {
    ...HOSTED_SPACE,
    gameTitle: 'Path Puzzles',
    startedAt: TWELVE_MINUTES_AGO,
    canStop: true,
    canLeave: false,
    canRename: true,
  };
  await mountCard(
    () => (
      <SpaceCardView
        space={hosted}
        onOpen={() => opened.push(hosted.spaceId)}
        actions={{
          onStop: (id) => stopped.push(id),
          onLeave: () => undefined,
          onRename: () => undefined,
          onCopyLink: () => undefined,
        }}
      />
    ),
    { width: 390, height: 844 }
  );
  expect(
    screen.getByTestId(SpaceCardTestIds.game(hosted.spaceId)).textContent
  ).toContain('Path Puzzles');
  expect(
    screen.getByTestId(SpaceCardTestIds.startedAt(hosted.spaceId)).textContent
  ).toContain('Started 12m ago');

  fireEvent.click(screen.getByTestId(SpaceCardTestIds.menu(hosted.spaceId)));
  flush();
  expect(
    screen.queryByTestId(SpaceCardTestIds.leave(hosted.spaceId))
  ).toBeNull();
  fireEvent.click(screen.getByTestId(SpaceCardTestIds.stop(hosted.spaceId)));
  expect(stopped).toEqual([hosted.spaceId]);
  expect(opened).toEqual([]);
});

test('on a compact screen a joined guest space card offers Leave without Stop or Rename', async () => {
  const left: string[] = [];
  const opened: string[] = [];
  const joined: SpaceCardData = {
    ...JOINED_SPACE,
    gameTitle: 'Board Arena',
    startedAt: TWELVE_MINUTES_AGO,
    canStop: false,
    canLeave: true,
    canRename: false,
  };
  await mountCard(
    () => (
      <SpaceCardView
        space={joined}
        onOpen={() => opened.push(joined.spaceId)}
        actions={{
          onStop: () => undefined,
          onLeave: (id) => left.push(id),
          onRename: () => undefined,
          onCopyLink: () => undefined,
        }}
      />
    ),
    { width: 390, height: 844 }
  );
  fireEvent.click(screen.getByTestId(SpaceCardTestIds.menu(joined.spaceId)));
  flush();
  expect(
    screen.queryByTestId(SpaceCardTestIds.stop(joined.spaceId))
  ).toBeNull();
  expect(
    screen.queryByTestId(SpaceCardTestIds.rename(joined.spaceId))
  ).toBeNull();
  fireEvent.click(screen.getByTestId(SpaceCardTestIds.leave(joined.spaceId)));
  expect(left).toEqual([joined.spaceId]);
  expect(opened).toEqual([]);
});
