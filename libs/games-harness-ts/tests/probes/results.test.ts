import { expect, expectTypeOf, test } from 'bun:test';
import { establishGameSession } from '@libs/game-session-harness-ts/game-session-lineup';
import { makeGameSessionMove } from '@libs/game-session-harness-ts/game-session-moves';
import { readGameSessionScreen } from '@libs/game-session-harness-ts/game-session-screen';
import {
  gameSystem,
  openGameHarness,
} from '@libs/game-session-harness-ts/game-system';
import {
  gameSessionOutcome,
  gameSessionWinners,
} from '@libs/game-session-shared-ts/game-session-outcome';
import {
  type GameRecordMetadata,
  type PlayedPosition,
  plainWinner,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { refusals } from '../reference-game/faulty-game';
import { MISERE_TALLY_GAME } from './misere-tally-game';

test('a game whose ending move loses for its mover keeps every law', () => {
  expect([...refusals(MISERE_TALLY_GAME).keys()]).toEqual([]);
});

const SYSTEM = gameSystem('misere-tally', [MISERE_TALLY_GAME]);

test('a game session credits the side the rules name, not the side that moved last', async () => {
  await using s = await openGameHarness(SYSTEM);
  const victory = MISERE_TALLY_GAME.fixtures.firstSideVictory;
  await s.apply(establishGameSession, 'misere-tally', {
    moves: victory.slice(0, -1),
  });
  await s.apply(makeGameSessionMove, 'bob', 'misere-tally', victory.at(-1));
  const finished = (await s.read(readGameSessionScreen, 'alice'))?.current;
  expect(finished?.status).toBe('completed');
  expect(finished?.outcome).toBe('white wins by counted to seven');
}, 120_000);

test('a result names one side, a draw, joint winners or none, but never a score', () => {
  const ended: PlayedPosition['winner'][] = [
    'white',
    'black',
    'draw',
    ['white', 'red'],
    null,
  ];
  const outcome: GameRecordMetadata['outcome'][] = ['white', 'draw'];
  expectTypeOf({ white: 12, black: 9 }).not.toExtend<
    GameRecordMetadata['outcome']
  >();
  expect([ended.length, outcome.length]).toEqual([5, 2]);
});

test('joint winners are a draw when they are every seat, and named in seat order otherwise', () => {
  const sides = ['white', 'black', 'red', 'blue'] as const;
  expect(plainWinner(['red', 'white'], sides)).toEqual(['white', 'red']);
  expect(plainWinner(['blue', 'red', 'black', 'white'], sides)).toBe('draw');
  expect(plainWinner(['black'], sides)).toBe('black');
  expect(() => plainWinner([], sides)).toThrow();
});

test('a game session stores joint winners and credits each of them', () => {
  const sides = ['white', 'black', 'red', 'blue'] as const;
  const outcome = gameSessionOutcome(['blue', 'white'], 'lowest score', sides);
  expect(outcome).toBe('white and blue win by lowest score');
  expect(
    gameSessionWinners({ status: 'completed', outcome, sides: [...sides] })
  ).toEqual(['white', 'blue']);
});
