import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  type BunRoomHost,
  createBunRoomHost,
} from '@pkgs/room-adapter-bun-server-ts/bun-room-host';
import { gameRoomModule } from '@pkgs/room-root-harness-ts/game-room';
import { MAX_CLIENT_FRAME_BYTES } from '@pkgs/room-root-shared-ts/bounds';

type CloseEventRecord = {
  readonly who: string;
  readonly code: number | undefined;
  readonly reason: string | undefined;
};

function createTestHost(): BunRoomHost {
  const { clock, timers } = createHarnessClock();
  let id = 0;
  return createBunRoomHost({
    modules: [gameRoomModule],
    clock,
    timers,
    createId: () => `socket-${++id}`,
    enqueueWake: (_topic, work) => {
      void work();
    },
  });
}

async function openActorSocket(
  room: BunRoomHost,
  closes: CloseEventRecord[],
  args: {
    readonly who: string;
    readonly actorId: string;
    readonly clientId: string;
  }
) {
  const data = room.accept({
    topic: 'room-codes',
    moduleName: gameRoomModule.name,
    actorId: args.actorId,
    clientId: args.clientId,
  });
  if (data === null) throw new Error(`${args.who} refused`);
  await room.open(
    data,
    () => undefined,
    (code, reason) => closes.push({ who: args.who, code, reason })
  );
  return data;
}

test('BunRoomHost.admit distinguishes 403 reserved identity from 400 missing fields', () => {
  const room = createTestHost();
  const reserved = room.admit({
    topic: 'room-1',
    moduleName: gameRoomModule.name,
    actorId: 'room:scheduler',
    clientId: 'phone',
  });
  expect(reserved).toMatchObject({ ok: false, status: 403 });

  const missing = room.admit({
    topic: '',
    moduleName: gameRoomModule.name,
    actorId: 'alice',
    clientId: 'phone',
  });
  expect(missing).toMatchObject({ ok: false, status: 400 });
  room.dispose();
});

test('BunRoomHost closes superseded sessions with 4000 and bad frames with 1003 / 1009', async () => {
  const room = createTestHost();
  const closes: CloseEventRecord[] = [];
  try {
    await openActorSocket(room, closes, {
      who: 'first',
      actorId: 'alice',
      clientId: 'phone',
    });
    const replacement = await openActorSocket(room, closes, {
      who: 'replacement',
      actorId: 'alice',
      clientId: 'phone',
    });
    expect(closes).toContainEqual({
      who: 'first',
      code: 4000,
      reason: 'session taken over',
    });

    await room.message(replacement, 'not valid json{{{');
    expect(closes).toContainEqual({
      who: 'replacement',
      code: 1003,
      reason: 'invalid JSON frame',
    });

    const bob = await openActorSocket(room, closes, {
      who: 'bob',
      actorId: 'bob',
      clientId: 'tablet',
    });
    await room.message(bob, '"'.padEnd(MAX_CLIENT_FRAME_BYTES + 2, 'x'));
    expect(closes).toContainEqual({
      who: 'bob',
      code: 1009,
      reason: 'frame too large',
    });
  } finally {
    room.dispose();
  }
});

test('BunRoomHost closes disconnected members with 4001 Space access ended', async () => {
  const room = createTestHost();
  const closes: CloseEventRecord[] = [];
  try {
    await openActorSocket(room, closes, {
      who: 'carol',
      actorId: 'carol',
      clientId: 'laptop',
    });
    await room.service(
      'room-codes',
      gameRoomModule.name,
      new Request('https://room-service/room-service', {
        method: 'POST',
        body: JSON.stringify({ operation: 'disconnect', identity: 'carol' }),
      })
    );
    expect(closes).toContainEqual({
      who: 'carol',
      code: 4001,
      reason: 'Space access ended',
    });
  } finally {
    room.dispose();
  }
});
