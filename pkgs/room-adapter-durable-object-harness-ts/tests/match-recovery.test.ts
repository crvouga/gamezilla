import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { DurableObjectRoomStorage } from '@pkgs/room-adapter-durable-object-shared-ts/storage';
import {
  AddOne,
  gameRoomModule,
  Move,
  readMatchStatus,
  readTimeLeftSeconds,
  readWinner,
  StartMatch,
} from '@pkgs/room-root-harness-ts/game-room';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import { createTimerScheduleStack } from '@pkgs/room-root-shared-ts/timer-schedule-stack';
import { MemoryKv } from './memory-kv';

type Change = 'start' | 'move';

function recoveryWorld(kv: MemoryKv) {
  const { clock, timers } = createHarnessClock({ startMs: 1700000000000 });
  let queue = Promise.resolve();
  let nextId = 0;
  const open = async () => {
    const schedule = createTimerScheduleStack({
      clock,
      timers,
      topic: 'room:match',
      createId: () => `wake-${++nextId}`,
      enqueueWake: (work) => {
        queue = queue.then(work);
      },
    });
    const server = new RoomServer({
      topic: 'room:match',
      module: gameRoomModule,
      storage: new DurableObjectRoomStorage(kv),
      clock,
      effectHandlers: [schedule.handler],
    });
    schedule.bindInject((args) => server.injectCommand(args));
    await server.hydrateFromStorage();
    return { server, dispose: schedule.dispose };
  };
  return { clock, open, settled: () => queue };
}

async function keepsDeadline(
  change: Change,
  outageSeconds: number
): Promise<void> {
  // regression: room-accepted-match-lost-deadline
  const kv = new MemoryKv();
  const world = recoveryWorld(kv);
  const first = await world.open();
  const start = {
    id: 'start',
    identity: 'white',
    payload: StartMatch({ whiteMs: 4000, blackMs: 4000 }),
  };
  if (change === 'move') await first.server.injectCommand(start);
  kv.interruptAfterTransaction = true;
  await expect(
    first.server.injectCommand(
      change === 'start'
        ? start
        : {
            id: 'move',
            identity: 'white',
            payload: Move({}),
          }
    )
  ).rejects.toThrow('stopped after transaction committed');
  first.dispose();
  world.clock.advance(outageSeconds * 1000);
  const returned = await world.open();
  const next = change === 'start' ? 'white' : 'black';
  expect(
    readTimeLeftSeconds(
      returned.server.getCommittedState(),
      next,
      world.clock.now()
    )
  ).toBe(Math.max(0, 4 - outageSeconds));
  world.clock.advance(Math.max(0, 4 - outageSeconds) * 1000);
  await world.settled();
  await returned.server.injectCommand({
    id: 'barrier',
    identity: 'observer',
    payload: AddOne({}),
  });
  expect(readMatchStatus(returned.server.getCommittedState())).toBe('over');
  expect(readWinner(returned.server.getCommittedState())).toBe(
    change === 'start' ? 'black' : 'white'
  );
  returned.dispose();
}

test.each([
  ['start', 2],
  ['start', 4],
  ['start', 9],
  ['move', 2],
  ['move', 4],
  ['move', 9],
] as const)(
  'a persisted %s keeps its deadline after a %s-second outage',
  (change, outageSeconds) => keepsDeadline(change, outageSeconds)
);
