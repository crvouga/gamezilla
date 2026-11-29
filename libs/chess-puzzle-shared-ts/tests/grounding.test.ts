import { expect, test } from 'bun:test';
import { puzzleCommentary } from '@libs/chess-puzzle-shared-ts/puzzle-commentary';

// regression: puzzle-assistant-theme-fiction
test('a theme label cannot make a solved non-mating board checkmate', () => {
  const result = puzzleCommentary({
    puzzleId: 'castle',
    fen: '4k3/8/p7/8/8/8/8/5RK1 b - - 1 2',
    status: 'solved',
    attemptFailed: false,
    solveIdx: 2,
    layoutKey: 0,
    wrongUci: null,
    hint: 'none',
    opponentReplying: false,
    viewingHistory: false,
  });
  expect(result?.kind).toBe('solved');
  expect(result?.text.toLowerCase()).not.toContain('checkmate');
});

// regression: puzzle-assistant-unavailable-is-illegal
test('unplayable data is described as unavailable rather than an illegal solver move', () => {
  const result = puzzleCommentary({
    puzzleId: 'broken',
    fen: null,
    status: 'invalid',
    attemptFailed: false,
    solveIdx: 0,
    layoutKey: 0,
    wrongUci: null,
    hint: 'none',
    opponentReplying: false,
    viewingHistory: false,
  });
  expect(result?.kind).toBe('unavailable');
  expect(result?.text).not.toContain('not legal');
});

// regression: puzzle-assistant-opponent-king
test('an opponent in check during its reply is not the solver in check', () => {
  const result = puzzleCommentary({
    puzzleId: 'reply',
    fen: '7k/7R/8/8/8/8/8/K7 b - - 1 1',
    status: 'solving',
    attemptFailed: false,
    solveIdx: 3,
    layoutKey: 0,
    wrongUci: null,
    hint: 'none',
    opponentReplying: true,
    viewingHistory: false,
  });
  expect(result?.kind).toBe('progress');
  expect(result?.text).not.toContain('Your king');
  expect(result?.text).not.toContain('has replied');
});

// regression: puzzle-assistant-history-diagnosis
test('an old wrong move is not diagnosed against a different historical board', () => {
  const result = puzzleCommentary({
    puzzleId: 'history',
    fen: '7k/7R/8/8/8/8/8/K7 b - - 1 1',
    status: 'wrong',
    attemptFailed: false,
    solveIdx: 1,
    layoutKey: 2,
    wrongUci: 'a1b1',
    hint: 'highlight',
    opponentReplying: false,
    viewingHistory: true,
  });
  expect(result?.kind).toBe('review');
  expect(result?.text).not.toContain('Your king');
  expect(result?.text).not.toContain('highlighted');
});

// regression: puzzle-failed-summary-contradicts-itself
test('a line finished after a wrong move is not praised as a clean solve', () => {
  const result = puzzleCommentary({
    puzzleId: 'castle',
    fen: '4k3/8/p7/8/8/8/8/5RK1 b - - 1 2',
    status: 'solved',
    attemptFailed: true,
    solveIdx: 2,
    layoutKey: 0,
    wrongUci: null,
    hint: 'none',
    opponentReplying: false,
    viewingHistory: false,
  });
  expect(result?.kind).toBe('solved');
  expect(result?.text).not.toContain('Well played');
  expect(result?.text).toContain('counts as failed');
});

// regression: puzzle-failed-summary-contradicts-itself
test('a checkmate found after a wrong move still says the attempt failed', () => {
  const result = puzzleCommentary({
    puzzleId: 'ladder',
    fen: 'R5k1/5ppp/8/8/8/8/8/6K1 b - - 1 1',
    status: 'solved',
    attemptFailed: true,
    solveIdx: 2,
    layoutKey: 0,
    wrongUci: null,
    hint: 'none',
    opponentReplying: false,
    viewingHistory: false,
  });
  expect(result?.kind).toBe('checkmate');
  expect(result?.text).toContain('Checkmate');
  expect(result?.text).toContain('counts as failed');
});
