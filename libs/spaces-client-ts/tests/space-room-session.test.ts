import { expect, spyOn, test } from 'bun:test';
import { createSpaceRoomSession } from '@libs/spaces-client-ts/space-room-session';
import { spaceStageLoading } from '@libs/spaces-client-ts/space-stage-loading';
import type { SpaceRoomConnectionBootstrap } from '@libs/spaces-device-shared-ts/space-room-connection-bootstrap';
import { GameSelected, GamesRoomAttr } from '@libs/spaces-shared-ts/games';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { RoomCacheInvalidated } from '@pkgs/room-root-shared-ts/cache-invalidation';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import { ROOM_WIRE_KIND, WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
import { waitFor } from '@solidjs/testing-library';
import { createRoot, createSignal, flush } from 'solid-js';
import { openSpaceRoom } from './open-space-room';

function transportDouble() {
  const readers = new Set<(frame: unknown) => void>();
  const closers = new Set<() => void>();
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
      const close = () => handlers.onClose?.();
      closers.add(close);
      return () => closers.delete(close);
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
    drop() {
      for (const close of closers) close();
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
    roomCurrent: true,
    startedHere: false,
    browseReady: true,
    hasSyncedState: RoomMetaAttr.hasSyncedState.from(state),
  })
    ? 'loading'
    : (GamesRoomAttr.selected.from(state) ?? 'picker');
}

function openFromLobby() {
  const lobby = transportDouble();
  const detail = transportDouble();
  const [clientId, setClientId] = createSignal('away:tab');
  let opens = 0;
  const { connection, dispose } = createRoot((dispose) => ({
    dispose,
    connection: createSpaceRoomSession({
      session: () => session,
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
  return {
    lobby,
    detail,
    connection,
    dispose,
    opens: () => opens,
    view: () => {
      setClientId('tab');
      flush();
    },
    room: async () => {
      await waitFor(() => expect(connection.room()).not.toBeNull());
      const room = connection.room();
      if (!room) throw new Error('missing room');
      return room;
    },
  };
}

test('opening a space whose lobby connection is live shows its room at once while it catches up', async () => {
  const open = openFromLobby();
  try {
    const room = await open.room();
    open.lobby.deliver(welcome(0, 1, [gameEntry(1, null)]));
    expect(stage(room)).toBe('picker');

    open.view();
    expect(open.opens()).toBe(1);
    expect(open.connection.room()).toBe(room);
    expect(open.connection.connectedClientId()).toBe('tab');
    expect(open.detail.sent).toContainEqual({
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.sync,
      fromSeq: 1,
    });
    expect(stage(room)).toBe('picker');
    open.detail.deliver(welcome(1, 2, [gameEntry(2, 'example-puzzle')]));
    expect(stage(room)).toBe('example-puzzle');

    open.detail.deliver({
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.committed,
      entries: [{ seq: 3, event: RoomCacheInvalidated({}) }],
    });
    expect(stage(room)).toBe('loading');
    open.detail.deliver(welcome(0, 0, []));
    expect(stage(room)).toBe('picker');
  } finally {
    open.dispose();
  }
});

test('opening a space whose lobby connection dropped waits until the room answers again', async () => {
  const open = openFromLobby();
  try {
    const room = await open.room();
    open.lobby.deliver(welcome(0, 1, [gameEntry(1, null)]));
    open.lobby.drop();

    open.view();
    expect(stage(room)).toBe('loading');
    open.detail.deliver(welcome(1, 3, [gameEntry(2, null)]));
    expect(stage(room)).toBe('loading');
    open.detail.deliver(welcome(2, 3, [gameEntry(3, 'example-puzzle')]));
    expect(stage(room)).toBe('example-puzzle');
  } finally {
    open.dispose();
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
