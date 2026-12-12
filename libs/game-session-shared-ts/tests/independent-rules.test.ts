import { expect, test } from 'bun:test';
import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import {
  ChangeGameSession,
  PlayGameSessionBot,
} from '@libs/game-session-shared-ts/game-session-commands';
import { GameSessionsAttr } from '@libs/game-session-shared-ts/game-session-state';
import { GamesRoomAttr } from '@libs/spaces-shared-ts/games';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import { createSpaceModule } from '@libs/spaces-shared-ts/space-module';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { ROOM_SCHEDULER_IDENTITY } from '@pkgs/room-root-shared-ts/builtin';
import { assertRoomModuleName } from '@pkgs/room-root-shared-ts/types';
import type {
  GameRules,
  TurnGameCapabilities,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { bots, notice, rules } from './reference-game';

function raceRoom(capabilities: TurnGameCapabilities, gameRules = rules) {
  const definition = defineGame({
    rules: gameRules,
    capabilities,
    turnAutomation: { choose: () => null, perform: async () => {} },
  });
  const module = createSpaceModule(
    assertRoomModuleName('race-room'),
    [definition],
    { now: () => 0, random: () => 0, authority: true }
  );
  const state = {
    ...module.commands.initialState(),
    ...GamesRoomAttr.selected(gameRules.id),
    ...SpaceMembersRoomAttr.seats({ alice: { joinedAt: '2026-10-15' } }),
  };
  return { module, state };
}

function raceDriver(room: ReturnType<typeof raceRoom>) {
  let state = room.state;
  let sequence = 0;
  const change = (input: Record<string, unknown>, accepted = true) => {
    const game = GameSessionsAttr.from(state).current;
    const result = room.module.commands.handleCommand(
      state,
      {
        id: `choice-${sequence++}`,
        ts: 0,
        payload: ChangeGameSession({
          gameId: game?.id ?? null,
          revision: game?.revision ?? 0,
          ...input,
        }),
      },
      'alice'
    );
    expect(result.ok).toBe(accepted);
    if (result.ok)
      for (const event of result.events)
        state = room.module.commands.applyEvent(state, event);
  };
  const current = () =>
    present(
      GameSessionsAttr.from(state).current,
      'GameSessionsAttr.from(state).current'
    );
  const botMove = (ply: number, game: ReturnType<typeof current>) => {
    const result = room.module.commands.handleCommand(
      state,
      {
        id: `bot-${ply}`,
        ts: ply * 1000,
        payload: PlayGameSessionBot({ gameId: game.id, side: game.turn, ply }),
      },
      ROOM_SCHEDULER_IDENTITY
    );
    expect(result.ok).toBe(true);
    if (result.ok)
      for (const event of result.events)
        state = room.module.commands.applyEvent(state, event);
  };
  const playBotGameToFinish = () => {
    for (let ply = 0; ply < 4; ply++) {
      const game = current();
      if (game.turn === 'white') {
        change({ operation: 'move', uci: 'advance-token', ply });
        continue;
      }
      botMove(ply, game);
    }
  };
  return {
    change,
    current,
    playBotGameToFinish,
    snapshot: () => state,
  };
}

test('a game that declares no game sessions cannot create one', () => {
  const { module, state } = raceRoom({
    matchmaking: {
      clockChoices: true as const,
      namespace: 'counting-race/',
      notice,
    },
    history: { record: String },
  });
  const result = module.commands.handleCommand(
    state,
    {
      id: 'choice-0',
      ts: 0,
      payload: ChangeGameSession({
        gameId: null,
        revision: 0,
        operation: 'create',
      }),
    },
    'alice'
  );
  expect(result.ok).toBe(false);
  expect(GameSessionsAttr.from(state).current).toBeNull();
});

test('a registration accepts only the opponent type it offers', () => {
  for (const offered of ['vs-human', 'vs-bot'] as const) {
    const { module, state } = raceRoom(
      offered === 'vs-human' ? { 'vs-human': {} } : { 'vs-bot': { bots } }
    );
    for (const mode of ['vs-human', 'vs-bot'] as const) {
      const result = module.commands.handleCommand(
        state,
        {
          id: mode,
          ts: 0,
          payload: ChangeGameSession({
            operation: 'create',
            mode,
            gameId: null,
            revision: 0,
          }),
        },
        'alice'
      );
      expect(result.ok).toBe(mode === offered);
    }
  }
});

// regression: game-session-action-length-coupling
test('an unrelated game uses the same configuration, bot turns, completion and replay contracts against its creator', () => {
  const driver = raceDriver(raceRoom({ 'vs-human': {}, 'vs-bot': { bots } }));
  driver.change({ operation: 'create', mode: 'vs-bot' });
  // regression: game-session-cosmetic-difficulty
  const beforeDifficulty = GameSessionsAttr.from(driver.snapshot()).current;
  driver.change(
    { operation: 'difficulty', side: 'black', difficulty: 'hard' },
    false
  );
  expect(GameSessionsAttr.from(driver.snapshot()).current).toEqual(
    beforeDifficulty
  );
  driver.change({ operation: 'ready' });
  driver.change({ operation: 'start' });
  driver.playBotGameToFinish();
  const game = driver.current();
  expect(game.fen).toBe('race:4');
  expect(game.status).toBe('completed');
  expect(game.outcome).toBe('black wins by finish line');
  expect(game.moves.map((move) => move.uci)).toEqual(
    Array(4).fill('advance-token')
  );
  driver.change({ operation: 'rematch' });
  expect(GameSessionsAttr.from(driver.snapshot()).current?.fen).toBe('race:0');
  expect(GameSessionsAttr.from(driver.snapshot()).history).toEqual([game]);
});

test('a game session credits the side the rules name as winner, not the mover', () => {
  // regression: game-session-mover-credited-win
  const misere: GameRules = {
    ...rules,
    play(position, action, history, actions) {
      const played = rules.play(position, action, history, actions);
      return played?.winner === 'black'
        ? { ...played, winner: 'white', reason: 'black counted to four' }
        : played;
    },
  };
  const driver = raceDriver(
    raceRoom({ 'vs-human': {}, 'vs-bot': { bots } }, misere)
  );
  driver.change({ operation: 'create', mode: 'vs-bot' });
  driver.change({ operation: 'ready' });
  driver.change({ operation: 'start' });
  driver.playBotGameToFinish();
  const game = driver.current();
  expect(game.status).toBe('completed');
  expect(game.outcome).toBe('white wins by black counted to four');
});

test('a finished game enters the history once, however often a new game is asked for', () => {
  const room = raceRoom({ 'vs-human': {}, 'vs-bot': { bots } });
  const module = room.module;
  let state = room.state;
  const send = (id: string, input: Record<string, unknown>, ts = 0) => {
    const game = GameSessionsAttr.from(state).current;
    const result = module.commands.handleCommand(
      state,
      {
        id,
        ts,
        payload: ChangeGameSession({
          gameId: game?.id ?? null,
          revision: game?.revision ?? 0,
          ...input,
        }),
      },
      'alice'
    );
    if (result.ok)
      for (const event of result.events)
        state = module.commands.applyEvent(state, event);
    return result.ok;
  };
  expect(send('create-1', { operation: 'create', mode: 'vs-human' })).toBe(
    true
  );
  expect(send('cancel-1', { operation: 'cancel' })).toBe(true);
  const first = present(
    GameSessionsAttr.from(state).current,
    'GameSessionsAttr.from(state).current'
  );
  expect(first.status).toBe('cancelled');

  expect(send('rematch-1', { operation: 'rematch' })).toBe(true);
  expect(send('rematch-1', { operation: 'rematch' })).toBe(false);
  expect(send('create-2', { operation: 'create', mode: 'vs-human' })).toBe(
    false
  );
  expect(GameSessionsAttr.from(state).history.map((g) => g.id)).toEqual([
    first.id,
  ]);

  expect(send('cancel-2', { operation: 'cancel' })).toBe(true);
  const second = present(
    GameSessionsAttr.from(state).current,
    'GameSessionsAttr.from(state).current'
  );
  expect(send('create-3', { operation: 'create', mode: 'vs-human' })).toBe(
    true
  );
  const history = GameSessionsAttr.from(state).history.map((g) => g.id);
  expect(history).toEqual([first.id, second.id]);
  expect(new Set(history).size).toBe(history.length);
});
