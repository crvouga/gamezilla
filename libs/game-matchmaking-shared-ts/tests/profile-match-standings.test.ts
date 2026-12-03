import { expect, test } from 'bun:test';
import {
  boardOf,
  finishedMatchOf,
  gameBoardsOf,
  matchResultFor,
} from '@libs/game-matchmaking-shared-ts/profile-match-standings';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const game = (
  white: string,
  black: string,
  outcome: string,
  extra: Record<string, unknown> = {}
) =>
  finishedMatchOf({
    white_id: white,
    black_id: black,
    outcome,
    fen: 'f',
    time_control: null,
    ...extra,
  });

test('tied wins share a rank, the next distinct score skips ahead, and ties order by id', () => {
  const board = boardOf([
    game('me', 'ann', 'white'),
    game('me', 'bob', 'white'),
    game('cat', 'me', 'white'),
  ]);
  expect(board.entries.map((e) => [e.person, e.wins, e.rank])).toEqual([
    ['me', 2, 1],
    ['cat', 1, 2],
    ['ann', 0, 3],
    ['bob', 0, 3],
  ]);
  expect(board.total).toBe(4);
});

test('deleted accounts never rank and a draw credits nobody', () => {
  const board = boardOf([
    game('me', 'deleted:x', 'black'),
    game('me', 'ann', 'draw'),
  ]);
  expect(board.entries.map((e) => e.person)).toEqual(['ann', 'me']);
  expect(board.entries.every((e) => e.wins === 0)).toBe(true);
});

test('a per-game board appears only once two games have been played', () => {
  const matches = [game('me', 'a', 'white'), game('me', 'b', 'white')];
  expect(gameBoardsOf(matches, () => 'game-a')).toEqual([]);
  const ids = ['game-a', 'game-b'];
  let turn = 0;
  const split = gameBoardsOf(matches, () => ids[turn++] ?? null);
  expect(split.map((g) => g.id)).toEqual(['game-a', 'game-b']);
});

test('a viewer sees won, lost or draw from the seat their id holds', () => {
  const match = game('me', 'you', 'black');
  expect(matchResultFor(match, 'me')).toBe('lost');
  expect(matchResultFor(match, 'you')).toBe('won');
  expect(matchResultFor(game('me', 'you', 'draw'), 'me')).toBe('draw');
});

test('rank is 1-based, non-decreasing down the board, and the board stays bounded', async () => {
  await assertProperty(
    'standing ranks',
    fc.property(
      fc.array(
        fc.record({
          white: fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f'),
          black: fc.constantFrom('g', 'h', 'i', 'j', 'k', 'l'),
          outcome: fc.constantFrom('white', 'black', 'draw'),
        }),
        { maxLength: 40 }
      ),
      (rows) => {
        const board = boardOf(
          rows.map((r) => game(r.white, r.black, r.outcome))
        );
        const ranks = board.entries.map((e) => e.rank);
        expect(ranks[0] ?? 1).toBe(1);
        expect(ranks).toEqual([...ranks].sort((x, y) => x - y));
        const wins = board.entries.map((e) => e.wins);
        expect(wins).toEqual([...wins].sort((x, y) => y - x));
        expect(board.total).toBeLessThanOrEqual(12);
      }
    )
  );
});
