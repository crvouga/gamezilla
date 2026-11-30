import { expect, expectTypeOf, test } from 'bun:test';
import type { PuzzleMarks } from '@pkgs/turn-game-shared-ts/game-puzzles';
import {
  COUNTING_RACE_GAME,
  COUNTING_RACE_PUZZLES,
} from '../reference-game/counting-race-game';
import { refusals } from '../reference-game/faulty-game';
import { areasOf } from './probe-verdict';

test('a board of buttons keeps every presentation and puzzle law', () => {
  expect([...refusals(COUNTING_RACE_GAME).keys()]).toEqual([]);
  expect(areasOf(COUNTING_RACE_GAME).bound).toContain('puzzles');
});

test("a puzzle surface's cells are whatever the game names: the race's counts", () => {
  expect(COUNTING_RACE_PUZZLES.marks('race:3w', 'leap')).toEqual({
    from: '3',
    to: '5',
  });
  expect(COUNTING_RACE_PUZZLES.isCell('5')).toBe(true);
  expect(COUNTING_RACE_PUZZLES.isCell('e4')).toBe(false);
  expectTypeOf({ from: null }).not.toExtend<PuzzleMarks>();
});
