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
    ...module.initialState(),
    ...GamesRoomAttr.selected(gameRules.id),
    ...SpaceMembersRoomAttr.seats({ alice: { joinedAt: '2026-10-15' } }),
  };
  return { module, state };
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
  const result = module.handle(
    state,
    {
      id: 'choice-0',
      ts: 0,
      payload: ChangeGameSession({
        gameId: null,
        revision: 0,
        operation: 'create',
      } as Parameters<typeof ChangeGameSession>[0]),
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
      const result = module.handle(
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
  const room = raceRoom({ 'vs-human': {}, 'vs-bot': { bots } });
  const module = room.module;
  let state = room.state;
  let sequence = 0;
  const change = (input: Record<string, unknown>, accepted = true) => {
    const game = GameSessionsAttr.from(state).current;
    const result = module.handle(
      state,
      {
        id: `choice-${sequence++}`,
        ts: 0,
        payload: ChangeGameSession({
          gameId: game?.id ?? null,
          revision: game?.revision ?? 0,
          ...input,
        } as Parameters<typeof ChangeGameSession>[0]),
      },
      'alice'
    );
    expect(result.ok).toBe(accepted);
    if (result.ok)
      for (const event of result.events) state = module.reduce(state, event);
  };
  change({ operation: 'create', mode: 'vs-bot' });
  // regression: game-session-cosmetic-difficulty
  const beforeDifficulty = GameSessionsAttr.from(state).current;
  change({ operation: 'difficulty', side: 'black', difficulty: 'hard' }, false);
  expect(GameSessionsAttr.from(state).current).toEqual(beforeDifficulty);
  change({ operation: 'ready' });
  change({ operation: 'start' });
  for (let ply = 0; ply < 4; ply++) {
    const game = GameSessionsAttr.from(state).current!;
    // Alice plays the first side; the bot takes every other turn.
    if (game.turn === 'white') {
      change({ operation: 'move', uci: 'advance-token', ply });
      continue;
    }
    const result = module.handle(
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
      for (const event of result.events) state = module.reduce(state, event);
  }
  const game = GameSessionsAttr.from(state).current!;
  expect(game.fen).toBe('race:4');
  expect(game.status).toBe('completed');
  expect(game.outcome).toBe('black wins by finish line');
  expect(game.moves.map((move) => move.uci)).toEqual(
    Array(4).fill('advance-token')
  );
  change({ operation: 'rematch' });
  expect(GameSessionsAttr.from(state).current?.fen).toBe('race:0');
  expect(GameSessionsAttr.from(state).history).toEqual([game]);
});

/**
 * The rules name the winner (`PlayedPosition.winner`), and a move may lose
 * for the side that made it: in this misère race, counting to four loses.
 * Matched games and puzzles already credited the rules' winner; custom
 * games credited the mover.
 */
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
  const room = raceRoom({ 'vs-human': {}, 'vs-bot': { bots } }, misere);
  let state = room.state;
  let sequence = 0;
  const change = (input: Record<string, unknown>) => {
    const game = GameSessionsAttr.from(state).current;
    const result = room.module.handle(
      state,
      {
        id: `choice-${sequence++}`,
        ts: 0,
        payload: ChangeGameSession({
          gameId: game?.id ?? null,
          revision: game?.revision ?? 0,
          ...input,
        } as Parameters<typeof ChangeGameSession>[0]),
      },
      'alice'
    );
    expect(result.ok).toBe(true);
    if (result.ok)
      for (const event of result.events)
        state = room.module.reduce(state, event);
  };
  change({ operation: 'create', mode: 'vs-bot' });
  change({ operation: 'ready' });
  change({ operation: 'start' });
  for (let ply = 0; ply < 4; ply++) {
    const game = GameSessionsAttr.from(state).current!;
    // Alice plays the first side; the bot takes every other turn.
    if (game.turn === 'white') {
      change({ operation: 'move', uci: 'advance-token', ply });
      continue;
    }
    const result = room.module.handle(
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
        state = room.module.reduce(state, event);
  }
  const game = GameSessionsAttr.from(state).current!;
  expect(game.status).toBe('completed');
  // Black made the last count, and lost by it.
  expect(game.outcome).toBe('white wins by black counted to four');
});

/**
 * Game history lists each finished game once (`useGameRecords` lists the
 * room's history beside matched games without merging by id). A finished
 * game leaves `current` for the history in the one transition that
 * replaces it; a repeated or competing request for a new game finds the
 * new one in place and is refused, so nothing is appended twice.
 */
test('a finished game enters the history once, however often a new game is asked for', () => {
  const room = raceRoom({ 'vs-human': {}, 'vs-bot': { bots } });
  const module = room.module;
  let state = room.state;
  const send = (id: string, input: Record<string, unknown>, ts = 0) => {
    const game = GameSessionsAttr.from(state).current;
    const result = module.handle(
      state,
      {
        id,
        ts,
        payload: ChangeGameSession({
          gameId: game?.id ?? null,
          revision: game?.revision ?? 0,
          ...input,
        } as Parameters<typeof ChangeGameSession>[0]),
      },
      'alice'
    );
    if (result.ok)
      for (const event of result.events) state = module.reduce(state, event);
    return result.ok;
  };
  expect(send('create-1', { operation: 'create', mode: 'vs-human' })).toBe(
    true
  );
  expect(send('cancel-1', { operation: 'cancel' })).toBe(true);
  const first = GameSessionsAttr.from(state).current!;
  expect(first.status).toBe('cancelled');

  expect(send('rematch-1', { operation: 'rematch' })).toBe(true);
  // The same request again, and a competing one, both find the new game.
  expect(send('rematch-1', { operation: 'rematch' })).toBe(false);
  expect(send('create-2', { operation: 'create', mode: 'vs-human' })).toBe(
    false
  );
  expect(GameSessionsAttr.from(state).history.map((g) => g.id)).toEqual([
    first.id,
  ]);

  expect(send('cancel-2', { operation: 'cancel' })).toBe(true);
  const second = GameSessionsAttr.from(state).current!;
  expect(send('create-3', { operation: 'create', mode: 'vs-human' })).toBe(
    true
  );
  const history = GameSessionsAttr.from(state).history.map((g) => g.id);
  expect(history).toEqual([first.id, second.id]);
  expect(new Set(history).size).toBe(history.length);
});
