import { expect, test } from 'bun:test';
import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import { ChangeGameSession } from '@libs/game-session-shared-ts/game-session-commands';
import {
  GameSessionsAttr,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import { GamesRoomAttr } from '@libs/spaces-shared-ts/games';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import { createSpaceModule } from '@libs/spaces-shared-ts/space-module';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import { createTimerScheduleStack } from '@pkgs/room-root-shared-ts/timer-schedule-stack';
import { assertRoomModuleName } from '@pkgs/room-root-shared-ts/types';
import { continuousRaceGame } from './reference-continuous-game';
import { bots, rules } from './reference-game';

function turnOnlyCurrentSession() {
  return {
    ...newGameSession({
      id: 'turn-only-session',
      creator: 'alice',
      position: rules.initial(),
    }),
    black: { kind: 'person' as const, person: 'bob' },
    status: 'active' as const,
    ready: ['white', 'black'],
    startedAt: 0,
    turnStartedAt: 0,
  };
}

function turnOnlyModule(turn: ReturnType<typeof defineGame>) {
  return createSpaceModule(
    assertRoomModuleName('mixed-games'),
    [turn, continuousRaceGame],
    { now: () => 0, random: () => 0, authority: true }
  );
}

function turnOnlyServer(
  turn: ReturnType<typeof defineGame>,
  time: ReturnType<typeof createHarnessClock>,
  schedules: ReturnType<typeof createTimerScheduleStack>,
  current: ReturnType<typeof turnOnlyCurrentSession>
) {
  const module = turnOnlyModule(turn);
  return new RoomServer({
    topic: 'space:turn-only',
    storage: new InMemoryRoomStorage(),
    clock: time.clock,
    effectHandlers: [schedules.handler],
    module: {
      ...module,
      commands: {
        ...module.commands,
        initialState: () => ({
          ...module.commands.initialState(),
          ...GamesRoomAttr.selected(turn.id),
          ...GameSessionsAttr({ current, history: [] }),
          ...SpaceMembersRoomAttr.seats({
            alice: { joinedAt: '2026-10-23' },
            bob: { joinedAt: '2026-10-23' },
          }),
        }),
      },
    },
  });
}

async function playFirstTurn(
  server: ReturnType<typeof turnOnlyServer>,
  time: ReturnType<typeof createHarnessClock>,
  current: ReturnType<typeof turnOnlyCurrentSession>
): Promise<void> {
  await server.hydrateFromStorage();
  await server.injectCommand({
    id: 'first-turn',
    identity: 'alice',
    payload: ChangeGameSession({
      gameId: current.id,
      revision: 0,
      operation: 'move',
      uci: 'advance-token',
      ply: 0,
    }),
  });
  const played = GameSessionsAttr.from(
    await server.readCommittedState()
  ).current;
  expect(played?.fen).toBe('race:1');
  expect(played?.moves.map((move) => move.uci)).toEqual(['advance-token']);
  expect(played?.execution).toBeUndefined();
  expect(time.clock.pendingOneShotCount()).toBe(0);
}

test('installing a simulation beside a turn game does not require simulation timers to play its turns', async () => {
  // regression: mixed-registry-requires-simulation-timers
  const turn = defineGame({
    rules: { ...rules, id: 'turn-race' },
    capabilities: { 'vs-human': {}, 'vs-bot': { bots } },
    turnAutomation: { choose: () => 'advance-token', perform: async () => {} },
  });
  const time = createHarnessClock();
  const schedules = createTimerScheduleStack({
    ...time,
    topic: 'space:turn-only',
    createId: () => 'turn-wake',
  });
  const current = turnOnlyCurrentSession();
  const server = turnOnlyServer(turn, time, schedules, current);
  schedules.bindInject((command) => server.injectCommand(command));
  try {
    await playFirstTurn(server, time, current);
  } finally {
    schedules.dispose();
    server.dispose();
  }
});
