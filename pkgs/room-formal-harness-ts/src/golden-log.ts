// @io-wall-ok filesystem
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Message } from '@pkgs/message-shared-ts/message';
import { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import {
  AddOne,
  ClaimRoom,
  gameRoomModule,
  Move,
  StartMatch,
  TakeOne,
  TurnAway,
} from '@pkgs/room-root-harness-ts/game-room';
import { SealNote } from '@pkgs/room-root-harness-ts/game-room-notes';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import { createTimerScheduleStack } from '@pkgs/room-root-shared-ts/timer-schedule-stack';
import type { LogEntry, RoomState } from '@pkgs/room-root-shared-ts/types';
import { FORMAL_DIR } from './formal-tools';

export const GOLDEN_LOG_PATH = join(FORMAL_DIR, 'golden', 'game-room-log.json');

export type GoldenLog = {
  readonly module: string;
  readonly entries: readonly LogEntry[];
  readonly stateHash: string;
};

const SCRIPT: readonly { readonly as: string; readonly payload: Message }[] = [
  { as: 'alice', payload: ClaimRoom({}) },
  { as: 'alice', payload: AddOne({}) },
  { as: 'bob', payload: AddOne({}) },
  { as: 'bob', payload: TakeOne({}) },
  { as: 'alice', payload: SealNote({ to: 'bob', text: 'for bob' }) },
  { as: 'alice', payload: TurnAway({ person: 'eve' }) },
  { as: 'white', payload: StartMatch({ whiteMs: 60_000, blackMs: 60_000 }) },
  { as: 'white', payload: Move({}) },
  { as: 'black', payload: Move({}) },
];

export async function currentGoldenLog(): Promise<GoldenLog> {
  const storage = new InMemoryRoomStorage();
  const { clock, timers } = createHarnessClock({ startMs: 1_000 });
  const schedule = createTimerScheduleStack({
    clock,
    timers,
    createId: () => 'golden-wake',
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
  schedule.bindInject((command) => server.injectCommand(command));
  await server.hydrateFromStorage();
  for (const [index, step] of SCRIPT.entries()) {
    clock.advance(1_000);
    await server.injectCommand({
      id: `golden-${String(index)}`,
      payload: step.payload,
      identity: step.as,
    });
  }
  const entries = await storage.loadEventsAfter('room:golden', 0);
  const stateHash = gameRoomModule.hash(server.getCommittedState());
  server.dispose();
  schedule.dispose();
  return { module: gameRoomModule.name, entries, stateHash };
}

export function readGoldenLog(): GoldenLog {
  return JSON.parse(readFileSync(GOLDEN_LOG_PATH, 'utf8')) as GoldenLog;
}

export async function regenerateGoldenLog(): Promise<void> {
  writeFileSync(
    GOLDEN_LOG_PATH,
    `${JSON.stringify(await currentGoldenLog(), null, 2)}\n`
  );
}
