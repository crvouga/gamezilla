import { expect, spyOn, test } from 'bun:test';
import { createSpaceRoomSession } from '@libs/spaces-client-ts/space-room-session';
import { spaceStageLoading } from '@libs/spaces-client-ts/space-stage-loading';
import { GameSelected, GamesRoomAttr } from '@libs/spaces-shared-ts/games';
import type { SpaceRoomConnectionBootstrap } from '@libs/spaces-shared-ts/space-room-connection-bootstrap';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { RoomCacheInvalidated } from '@pkgs/room-root-shared-ts/cache-invalidation';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import { ROOM_WIRE_KIND, WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
import { waitFor } from '@solidjs/testing-library';
import { createRoot, createSignal, flush } from 'solid-js';
import { openSpaceRoom } from './open-space-room';

function transportDouble() {
  const readers = new Set<(frame: unknown) => void>();
  const sent: unknown[] = [];
  const transport: ClientTransport = {
    isConnected: true,
    connect: () => {},
    subscribe(reader) {
      readers.add(reader);
      return () => readers.delete(reader);
    },
    onHandlers(handlers) {
      handlers.onOpen?.();
      return () => {};
    },
    sendJson: (frame) => {
      sent.push(frame);
    },
    destroy: () => readers.clear(),
  };
  return {
    transport,
    sent,
    deliver(frame: unknown) {
      for (const read of readers) read(frame);
    },
  };
}

const session: SpaceRoomConnectionBootstrap = {
  spaceId: 'friday',
  myId: 'host',
  installId: 'phone',
  clientId: 'tab',
  hostsSpace: true,
};

const logger = {
  error(message: string) {
    throw new Error(message);
  },
};

const gameEntry = (seq: number, game: string | null) => ({
  seq,
  event: GameSelected({ game }),
});

function welcome(
  fromSeq: number,
  lastSeq: number,
  entries: ReturnType<typeof gameEntry>[]
) {
  return {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.welcome,
    fromSeq,
    lastSeq,
    entries,
  };
}

function stage(room: Awaited<ReturnType<typeof openSpaceRoom>>) {
  const state = room.getSnapshot();
  return spaceStageLoading({
    live: true,
    online: true,
    roomHydrated: true,
    browseReady: true,
    hasSyncedState: RoomMetaAttr.hasSyncedState.from(state),
  })
    ? 'loading'
    : (GamesRoomAttr.selected.from(state) ?? 'picker');
}

// regression: space-stage-shows-game-picker-before-chosen-game
test('opening a prefetched space catches up from its lobby cursor before revealing the selected game', async () => {
  const lobby = transportDouble();
  const detail = transportDouble();
  const [identity, setIdentity] = createSignal(session);
  const [clientId, setClientId] = createSignal('away:tab');
  let opens = 0;
  const { connection, dispose } = createRoot((dispose) => ({
    dispose,
    connection: createSpaceRoomSession({
      session: identity,
      clientId,
      transportFor: (_session, id) =>
        id === 'tab' ? detail.transport : lobby.transport,
      open: (identity, transport) => {
        opens++;
        return openSpaceRoom(identity.spaceId, {}, transport);
      },
      logger,
    }),
  }));
  try {
    await waitFor(() => expect(connection.room()).not.toBeNull());
    const room = connection.room();
    if (!room) throw new Error('missing room');
    lobby.deliver(welcome(0, 1, [gameEntry(1, null)]));
    expect(stage(room)).toBe('picker');

    setIdentity({ ...session });
    flush();
    expect(connection.room()).toBe(room);
    setClientId('tab');
    flush();
    expect(opens).toBe(1);
    expect(connection.room()).toBe(room);
    expect(connection.connectedClientId()).toBe('tab');
    expect(detail.sent).toContainEqual({
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.sync,
      fromSeq: 1,
    });
    expect(stage(room)).toBe('loading');
    lobby.deliver(welcome(1, 1, []));
    expect(stage(room)).toBe('loading');
    detail.deliver(welcome(1, 3, [gameEntry(2, null)]));
    expect(stage(room)).toBe('loading');
    detail.deliver(welcome(2, 3, [gameEntry(3, 'example-puzzle')]));
    expect(stage(room)).toBe('example-puzzle');

    detail.deliver({
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.committed,
      entries: [{ seq: 4, event: RoomCacheInvalidated({}) }],
    });
    expect(stage(room)).toBe('loading');
    detail.deliver(welcome(0, 0, []));
    expect(stage(room)).toBe('picker');
  } finally {
    dispose();
  }
});

test('a room that finishes opening after switching spaces cannot replace the current room', async () => {
  const [identity, setIdentity] = createSignal(session);
  const delayed = Promise.withResolvers<void>();
  const late = await openSpaceRoom('friday');
  const destroyed = spyOn(late, 'destroy');
  const next = await openSpaceRoom('saturday');
  const { connection, dispose } = createRoot((dispose) => ({
    dispose,
    connection: createSpaceRoomSession({
      session: identity,
      clientId: () => 'tab',
      transportFor: () => transportDouble().transport,
      open: async (space) => {
        if (space.spaceId === 'saturday') return next;
        await delayed.promise;
        return late;
      },
      logger,
    }),
  }));
  try {
    flush();
    setIdentity({ ...session, spaceId: 'saturday' });
    flush();
    await waitFor(() => expect(connection.room()).toBe(next));
    delayed.resolve();
    await waitFor(() => expect(destroyed).toHaveBeenCalledTimes(1));
    expect(connection.room()).toBe(next);
    expect(connection.roomIsCurrent(late)).toBe(false);
    expect(connection.roomIsCurrent(next)).toBe(true);
  } finally {
    dispose();
  }
});
