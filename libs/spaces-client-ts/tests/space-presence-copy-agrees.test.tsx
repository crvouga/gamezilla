/** @jsxImportSource @solidjs/web */
/**
 * What the lobby card, the miniplayer and the join screen say about who is
 * in a space is one answer: the people its own People list counts, read
 * from the room this device holds for that space, on whichever screen.
 */

import { afterEach, expect, test } from 'bun:test';
import { ModerationProvider } from '@libs/moderation-client-ts/moderation-context';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { MiniplayerSpaceSummary } from '@libs/spaces-client-ts/miniplayer-space-summary';
import { SpaceCardView } from '@libs/spaces-client-ts/space-card-view';
import type { SpaceJoinConnection } from '@libs/spaces-client-ts/space-join-screen-view';
import { SpaceJoinScreenView } from '@libs/spaces-client-ts/space-join-screen-view';
import type { SpaceOpenRoomEntry } from '@libs/spaces-client-ts/space-open-rooms-store';
import {
  SpaceOpenRoomsStoreProvider,
  useSpaceOpenRoomsRegistry,
} from '@libs/spaces-client-ts/space-open-rooms-store';
import { SpaceRoomProvider } from '@libs/spaces-client-ts/space-room-context';
import { useSpaceCardData } from '@libs/spaces-client-ts/use-space-card-data';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import type { RoomActor } from '@pkgs/room-root-shared-ts/types';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { StaticAppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { cleanup } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createEffect, flush } from 'solid-js';

afterEach(cleanup);

const HOST = '5a1e0000-0000-4000-8000-000000000001';
const FRIEND = '5a1e0000-0000-4000-8000-000000000002';
const VISITOR = '5a1e0000-0000-4000-8000-000000000003';
const SPACE = '5bace000-0000-4000-8000-000000000001';
const NAMES: Readonly<Record<string, string>> = {
  [HOST]: 'jordan_plays',
  [FRIEND]: 'robin_42',
  [VISITOR]: 'sam',
};

type Room = SpaceOpenRoomEntry['room'];

/** The host as the room lists them while their space is not on screen. */
const HOST_IN_LOBBY: RoomActor = { id: HOST, clientId: 'away:host-device' };
/** The host with their space on screen. */
const HOST_IN_SPACE: RoomActor = { id: HOST, clientId: 'host-device' };
/** The friend with the space on screen. */
const FRIEND_IN_SPACE: RoomActor = { id: FRIEND, clientId: 'friend-device' };

/**
 * The space's room as a device holds it, connected: who has a device in
 * it, and who has joined (holds a seat) whether or not they are looking.
 */
function roomWith(args: {
  readonly roster: readonly RoomActor[];
  readonly joined: readonly string[];
}): Room {
  const state = {
    ...RoomMetaAttr.isConnected(true),
    ...RoomMetaAttr.isSynced(true),
    ...RoomMetaAttr.hasRoster(true),
    ...SpaceMembersRoomAttr.seats(
      Object.fromEntries(
        args.joined.map((id) => [id, { joinedAt: '2026-11-29T12:00:00.000Z' }])
      )
    ),
  };
  return {
    getSnapshot: () => state,
    getRoster: () => args.roster,
    getLog: () => [],
    subscribe: () => () => undefined,
    dispatch: () => undefined,
  } as unknown as Room;
}

/** The rows this device's local data answers a read with. */
function localRows(query: Sql<unknown>): readonly Record<string, unknown>[] {
  if (/FROM spaces AS s\s+INNER JOIN profile/.test(query.sql))
    return [{ username: NAMES[HOST] }];
  if (/FROM spaces\b/.test(query.sql))
    return [
      {
        id: SPACE,
        title: 'Friday game night',
        host_id: null,
        created_at: '2026-11-29T12:00:00.000Z',
        ended_at: null,
        visibility: 'public',
        host_account_id: null,
        host_member_id: HOST,
        is_open: 1,
        is_member: 1,
      },
    ];
  if (/FROM profile\b/.test(query.sql)) {
    const id = query.values.find((value) => typeof value === 'string');
    const username = typeof id === 'string' ? NAMES[id] : undefined;
    return username === undefined
      ? []
      : [{ id, username, avatar_config: null, account_kind: null }];
  }
  return [];
}

/** Local data that has answered every read, on a device that is online. */
function localData(): SyncEngine {
  const answered = (rows: readonly Record<string, unknown>[]) => ({
    getSnapshot: () => rows,
    getHydrated: () => true,
    subscribe: () => () => undefined,
  });
  return {
    watch: (query: Sql<unknown>) => answered(localRows(query)),
    mutationFeedback: () => answered([]),
    subscribeQuery: () => ({ unsubscribe: () => undefined }),
    status: {
      getSnapshot: () => ({ hasEverSynced: true, online: true }),
      subscribe: () => () => undefined,
    },
  } as unknown as SyncEngine;
}

/** Holds `room` for the space, as the app does for every space it is in. */
function HeldRoom(props: { readonly room: Room | null }): JSX.Element {
  const setEntry = useSpaceOpenRoomsRegistry();
  createEffect(
    () => props.room,
    (room) => {
      if (room === null) return undefined;
      setEntry(SPACE, { room, clientId: 'this-device', isCurrent: () => true });
      return () => setEntry(SPACE, null);
    }
  );
  return null;
}

/**
 * One person's device outside the space's own screen (the lobby, any tab,
 * the join screen), holding `room` for the space or no room at all.
 */
async function onDevice(
  viewer: string,
  room: Room | null,
  ui: () => JSX.Element
): Promise<HTMLElement> {
  const store = new SecureStorageStore({
    getItem: () => Promise.resolve(viewer),
    setItem: () => Promise.resolve(),
    deleteItem: () => Promise.resolve(),
  });
  const time = createHarnessClock();
  const { container } = renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <StaticAppRouterProvider
          router={{
            push: () => undefined,
            replace: () => undefined,
            back: () => undefined,
            canGoBack: () => false,
          }}
        >
          <IdProvider createId={() => viewer} random={() => 0.5}>
            <SecureStorageStoreProvider value={store}>
              <SyncEngineProvider value={localData()}>
                <ModerationProvider rules={shippedModerationRules()}>
                  <SpaceOpenRoomsStoreProvider>
                    <HeldRoom room={room} />
                    {ui()}
                  </SpaceOpenRoomsStoreProvider>
                </ModerationProvider>
              </SyncEngineProvider>
            </SecureStorageStoreProvider>
          </IdProvider>
        </StaticAppRouterProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  // The stored identity resolves, as it does before any screen paints.
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
  flush();
  return container;
}

/** The space's lobby card, wired to local data as the lobby wires it. */
function LobbyCard(): JSX.Element {
  const space = useSpaceCardData(() => SPACE);
  return <SpaceCardView space={space()} onOpen={() => undefined} />;
}

/**
 * The join screen for the space, mounted as the space's route mounts it
 * and wired to local data, with the host's link as given.
 */
function JoinScreen(props: {
  readonly connection: SpaceJoinConnection;
}): JSX.Element {
  return (
    <SpaceRoomProvider spaceId={SPACE}>
      <JoinInvitation connection={props.connection} />
    </SpaceRoomProvider>
  );
}

function JoinInvitation(props: {
  readonly connection: SpaceJoinConnection;
}): JSX.Element {
  const space = useSpaceCardData(() => SPACE);
  return (
    <SpaceJoinScreenView
      title={space().title}
      status="live"
      connection={props.connection}
      needsConnection={false}
      space={space()}
      canLeave={false}
      joinPending={false}
      joinDisabled={false}
      onJoin={() => Promise.resolve()}
      onLeave={() => undefined}
      onBackToSpaces={() => undefined}
      onRetry={() => Promise.resolve()}
    />
  );
}

function faces(container: HTMLElement): number {
  return container.querySelectorAll(
    '[data-component="AvatarGroup"] [data-component="Avatar"]'
  ).length;
}

/** What a surface says about who is in the space, if anything. */
function saysAboutPeople(container: HTMLElement): string[] {
  const text = container.textContent ?? '';
  return [
    'No guests yet',
    'No one else here',
    'person here',
    'people here',
  ].filter((phrase) => text.includes(phrase));
}

// regression: space-presence-copy-disagrees
test('a host in the lobby sees the guest who is in their space, on the card and in the miniplayer', async () => {
  const room = roomWith({
    roster: [HOST_IN_LOBBY, FRIEND_IN_SPACE],
    joined: [FRIEND],
  });
  const card = await onDevice(HOST, room, () => <LobbyCard />);
  expect(card.textContent).toContain('Hosted by you');
  expect(saysAboutPeople(card)).toEqual([]);
  expect(faces(card)).toBe(1);
  cleanup();
  const miniplayer = await onDevice(HOST, room, () => (
    <MiniplayerSpaceSummary spaceId={SPACE} />
  ));
  expect(miniplayer.textContent).toContain('2 people here');
});

// regression: space-presence-copy-disagrees
test('once the guest steps out, the card and the miniplayer both say only the host is there', async () => {
  // The friend still holds their seat; they are just not in the space now,
  // so its People list shows the host alone.
  const room = roomWith({ roster: [HOST_IN_LOBBY], joined: [FRIEND] });
  const card = await onDevice(HOST, room, () => <LobbyCard />);
  expect(saysAboutPeople(card)).toEqual(['No one else here']);
  expect(faces(card)).toBe(0);
  cleanup();
  const miniplayer = await onDevice(HOST, room, () => (
    <MiniplayerSpaceSummary spaceId={SPACE} />
  ));
  expect(miniplayer.textContent).toContain('1 person here');
});

// regression: space-presence-copy-disagrees
test('a friend who stepped out of a space they joined is never told nobody is in it', async () => {
  // Stepping out suspends the friend's connection: their device holds no
  // room for the space, so it cannot say who is there and does not guess.
  const card = await onDevice(FRIEND, null, () => <LobbyCard />);
  expect(card.textContent).toContain('Hosted by jordan_plays');
  expect(saysAboutPeople(card)).toEqual([]);
  cleanup();
  const miniplayer = await onDevice(FRIEND, null, () => (
    <MiniplayerSpaceSummary spaceId={SPACE} />
  ));
  expect(miniplayer.textContent).toContain('jordan_plays');
  expect(saysAboutPeople(miniplayer)).toEqual([]);
});

// regression: space-presence-copy-disagrees
test('the join screen counts a live host among the people here', async () => {
  const room = roomWith({ roster: [HOST_IN_SPACE], joined: [] });
  const screen = await onDevice(VISITOR, room, () => (
    <JoinScreen connection="ready" />
  ));
  expect(saysAboutPeople(screen)).toEqual(['person here']);
  expect(screen.textContent).toContain('1 person here');
  expect(
    screen.querySelector('[data-testid="space-join-guests"]')?.textContent
  ).toBe('jordan_plays');
  expect(faces(screen)).toBe(1);
});

// regression: space-presence-copy-disagrees
test('the join screen names the host and whoever else is in the space', async () => {
  const room = roomWith({
    roster: [HOST_IN_SPACE, FRIEND_IN_SPACE],
    joined: [FRIEND],
  });
  const screen = await onDevice(VISITOR, room, () => (
    <JoinScreen connection="ready" />
  ));
  expect(screen.textContent).toContain('2 people here');
  expect(
    screen.querySelector('[data-testid="space-join-guests"]')?.textContent
  ).toBe('jordan_plays and 1 other');
});

// regression: space-presence-copy-disagrees
test('while the host is still being checked, the join screen does not say who is there', async () => {
  const screen = await onDevice(VISITOR, null, () => (
    <JoinScreen connection="loading" />
  ));
  expect(screen.textContent).toContain('Checking the host’s connection…');
  expect(saysAboutPeople(screen)).toEqual([]);
});
