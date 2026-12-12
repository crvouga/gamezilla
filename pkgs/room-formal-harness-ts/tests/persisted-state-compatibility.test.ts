import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Message } from '@pkgs/message-shared-ts/message';
import { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import {
  currentGoldenLog,
  readGoldenLog,
} from '@pkgs/room-formal-harness-ts/golden-log';
import { gameRoomModule } from '@pkgs/room-root-harness-ts/game-room';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import { createTimerScheduleStack } from '@pkgs/room-root-shared-ts/timer-schedule-stack';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';

test('a log committed by an earlier release still hydrates to the same state', async () => {
  const golden = readGoldenLog();
  const storage = new InMemoryRoomStorage();
  for (const entry of golden.entries)
    await storage.commitCommand('room:golden', `stored-${String(entry.seq)}`, [
      entry,
    ]);
  const { clock, timers } = createHarnessClock({ startMs: 1 });
  const schedule = createTimerScheduleStack({
    clock,
    timers,
    createId: () => 'wake',
    topic: 'room:golden',
  });
  const server = new RoomServer<RoomState, Message, Message, string>({
    topic: 'room:golden',
    module: gameRoomModule,
    storage,
    clock,
    timers,
    effectHandlers: [schedule.handler],
  });
  await server.hydrateFromStorage();
  expect(gameRoomModule.commands.hash(server.getCommittedState())).toBe(
    golden.stateHash
  );
  server.dispose();
  schedule.dispose();
});

test('the committed golden log is exactly what the current release writes', async () => {
  expect(await currentGoldenLog()).toEqual(readGoldenLog());
});
