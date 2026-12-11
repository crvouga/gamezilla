import { expect, test } from 'bun:test';
import {
  loosePieceOfMover,
  suggestChessMove,
} from '@pkgs/chess-rules-shared-ts/coach-suggestion';
import {
  ChessGameReviewer,
  type ChessVerdict,
  moveAccuracy,
} from '@pkgs/chess-rules-shared-ts/game-review';
import {
  faultsOf,
  gainfulCapture,
} from '@pkgs/chess-rules-shared-ts/move-facts';
import { openingName } from '@pkgs/chess-rules-shared-ts/openings';
import { Chess } from 'chess.js';

function review(pgn: string): ReadonlyMap<string, ChessVerdict> {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const moves = chess.history({ verbose: true }).map((move) => ({
    uci: move.lan,
    san: move.san,
    before: move.before,
    after: move.after,
  }));
  const reviewer = new ChessGameReviewer(moves);
  expect(reviewer.total).toBe(moves.length);
  const verdicts = new Map<string, ChessVerdict>();
  for (const move of moves) {
    const verdict = reviewer.next();
    if (verdict !== null) verdicts.set(`${verdict.side} ${move.san}`, verdict);
  }
  expect(reviewer.next()).toBeNull();
  return verdicts;
}

test("walking into Scholar's mate is the blunder, and the mate is the best move", () => {
  const verdicts = review('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#');
  expect(verdicts.get('white e4')?.grade).toBe('book');
  const blunder = verdicts.get('black Nf6');
  expect(blunder?.grade).toBe('blunder');
  expect(blunder?.faults[0]).toEqual({ kind: 'allowed mate', moves: 1 });
  expect(blunder?.score).toBe('M1');
  const mate = verdicts.get('white Qxf7#');
  expect(mate?.grade).toBe('best');
  expect(mate?.merits[0]).toEqual({ kind: 'mates' });
  expect(mate?.better).toBeNull();
});

test('a queen thrown away is named before the pawn that was free', () => {
  const chess = new Chess();
  chess.loadPgn('1. e4 g5 2. Qh5 a6');
  const before = chess.fen();
  chess.move('Qxh7');
  const faults = faultsOf({
    before,
    after: chess.fen(),
    uci: 'h5h7',
    best: 'h5g5',
    reply: 'h8h7',
    mateBefore: null,
    mateAfter: null,
  });
  expect(faults.map((fault) => fault.kind)).toEqual([
    'loses piece',
    'missed capture',
  ]);
});

test('a guarded queen a pawn could have taken is the chance that was missed', () => {
  const chess = new Chess();
  chess.loadPgn('1. e4 d5 2. Nf3 Qd7 3. d4 Qf5');
  const before = chess.fen();
  chess.move('Qd3');
  const faults = faultsOf({
    before,
    after: chess.fen(),
    uci: 'd1d3',
    best: 'e4f5',
    reply: 'f5e4',
    mateBefore: null,
    mateAfter: null,
  });
  expect(faults[0]).toEqual({
    kind: 'missed capture',
    piece: 'q',
    square: 'f5',
    unguarded: false,
  });
});

test('leaving a queen where a pawn takes it names the piece and the square', () => {
  const verdicts = review('1. e4 e5 2. Qh5 Nc6 3. Qg6 hxg6');
  const loss = verdicts.get('white Qg6');
  expect(loss?.grade).toBe('blunder');
  expect(loss?.faults).toContainEqual(
    expect.objectContaining({ kind: 'loses piece', piece: 'q', square: 'g6' })
  );
  expect(loss?.better).not.toBeNull();
  expect(verdicts.get('black hxg6')?.merits).toContainEqual(
    expect.objectContaining({ kind: 'wins piece', piece: 'q' })
  );
});

test('a capture that loses as much as it wins is not called a gain', () => {
  const defended =
    'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  expect(gainfulCapture(defended, 'e4d5')).toBeNull();
});

test('a review may start part-way and still know the opening so far', () => {
  const chess = new Chess();
  chess.loadPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5');
  const moves = chess.history({ verbose: true }).map((move) => ({
    uci: move.lan,
    san: move.san,
    before: move.before,
    after: move.after,
  }));
  const reviewer = new ChessGameReviewer(moves, { from: 4, nodes: 2000 });
  expect(reviewer.total).toBe(1);
  expect(reviewer.next()).toMatchObject({
    grade: 'book',
    opening: 'Ruy Lopez',
  });
  expect(reviewer.next()).toBeNull();
});

test('a suggestion names the piece to move and what the move gains', () => {
  const mate = suggestChessMove('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
  expect(mate).toMatchObject({ san: 'Rd8#', piece: 'r', from: 'd1', mate: 1 });
  expect(suggestChessMove('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toBeNull();
});

test('an undefended piece of the side to move is pointed out, a defended one is not', () => {
  const loose = 'rnbqkbnr/pppp1ppp/8/4p3/3N4/8/PPP1PPPP/RNBQKB1R w KQkq - 0 2';
  expect(loosePieceOfMover(loose)).toBeNull();
  const open = 'rnbqkbnr/pppp1ppp/8/4p1N1/8/8/PPPPPPPP/RNBQKB1R w KQkq - 0 2';
  expect(loosePieceOfMover(open)).toEqual({ piece: 'n', square: 'g5' });
});

test('accuracy falls as winning chances are given away, from 100 to 0', () => {
  expect(moveAccuracy(0)).toBe(100);
  expect(moveAccuracy(0.1)).toBeLessThan(moveAccuracy(0.05));
  expect(moveAccuracy(1)).toBe(0);
});

test('an opening is named once the game has followed it', () => {
  expect(openingName(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'])).toBe('Ruy Lopez');
  expect(openingName(['e4', 'e5'])).toBeNull();
  expect(openingName(['a3', 'a6', 'h3', 'h6'])).toBeNull();
});

test('thinking in slices reaches the verdict it would have reached at once', () => {
  const chess = new Chess();
  chess.loadPgn('1. e4 e5 2. Qh5 Nc6 3. Qg6 hxg6');
  const moves = chess.history({ verbose: true }).map((move) => ({
    uci: move.lan,
    san: move.san,
    before: move.before,
    after: move.after,
  }));
  const whole = new ChessGameReviewer(moves);
  const sliced = new ChessGameReviewer(moves);
  let slices = 0;
  for (const _ of moves) {
    for (let step = 0; step < 1000 && !sliced.think(); step += 1) slices += 1;
    expect(sliced.next()).toEqual(whole.next());
  }
  expect(slices).toBeGreaterThan(moves.length * 2);
  expect(sliced.think()).toBe(true);
  expect(sliced.next()).toBeNull();
});
