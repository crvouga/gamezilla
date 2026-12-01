import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createBunRoomHost } from '@pkgs/room-adapter-bun-server-ts/bun-room-host';
import { gameRoomModule } from '@pkgs/room-root-harness-ts/game-room';
import { MAX_CLIENT_FRAME_BYTES } from '@pkgs/room-root-shared-ts/bounds';

function host() {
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

test.each(['room:scheduler', 'room:presence', 'room-service'])(
  'a socket claiming the reserved identity %p is not accepted',
  (actorId) => {
    // regression: room-connection-registers-as-system-identity
    expect(
      host().accept({
        topic: 'literal-room',
        moduleName: gameRoomModule.name,
        actorId,
        clientId: 'phone',
      })
    ).toBeNull();
  }
);

test('a frame over the platform message limit closes the socket', async () => {
  // regression: room-oversize-frame-parsed
  const room = host();
  const data = room.accept({
    topic: 'literal-room',
    moduleName: gameRoomModule.name,
    actorId: 'alice',
    clientId: 'phone',
  });
  if (data === null) throw new Error('connection refused');
  let closed = 0;
  await room.open(
    data,
    () => undefined,
    () => {
      closed += 1;
    }
  );
  await room.message(data, '"'.padEnd(MAX_CLIENT_FRAME_BYTES + 2, 'x'));
  expect(closed).toBe(1);
});
