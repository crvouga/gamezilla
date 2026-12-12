import { expect, test } from 'bun:test';
import { missingPuzzleMoves } from '@libs/game-puzzle-client-ts/recover-puzzle-moves';
import type { PuzzleInteractionRow } from '@libs/game-puzzle-shared-ts/interaction-entities';

const started: PuzzleInteractionRow = {
  kind: 'started',
  puzzleId: 'p',
  puzzleRating: 1000,
  solveIdx: 0,
  uci: null,
  correct: null,
  at: '2026-01-01T00:00:00Z',
};
const room = {
  puzzleId: 'p',
  line: 'two two three',
  furthest: 2,
  layout: { start: 0, solverStep: 1 } as const,
  interactions: [started],
};

test('only accepted solver actions are recovered, including repeated actions', () => {
  expect(missingPuzzleMoves(room)).toEqual([
    { solveIdx: 0, uci: 'two' },
    { solveIdx: 1, uci: 'two' },
  ]);
  expect(
    missingPuzzleMoves({
      ...room,
      layout: { start: 1, solverStep: 2 },
      line: 'a b c d e',
      furthest: 5,
    })
  ).toEqual([
    { solveIdx: 1, uci: 'b' },
    { solveIdx: 3, uci: 'd' },
  ]);
});

test('resume a matching prefix without overwriting conflicts or finished plays', () => {
  const first = {
    ...started,
    kind: 'moved' as const,
    uci: 'two',
    correct: true,
  };
  const recover = (row: PuzzleInteractionRow) =>
    missingPuzzleMoves({ ...room, interactions: [started, row] });
  expect(recover(first)).toEqual([{ solveIdx: 1, uci: 'two' }]);
  expect(recover({ ...first, uci: 'other' })).toEqual([]);
  expect(recover({ ...started, kind: 'failed' })).toEqual([]);
});
