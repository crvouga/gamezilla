import { describe, expect, test } from 'bun:test';
import { FAST_SLIDE_MS } from '../src/chess-board-preferences';
import { type BoardKind, openBoard } from './chess-board-look';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const STAGED_MS = 400;
const BOARD_OWN_MS = 150;
const KINDS: readonly BoardKind[] = ['puzzle-play', 'puzzle-review'];

describe.each(KINDS)('the chess %s board', (kind) => {
  test('shows coordinates unless the player turns them off', async () => {
    const shown = await openBoard({ kind, saved: {}, position: START });
    expect(shown.coordinateLabels()).toBe(16);
    shown.unmount();
    const hidden = await openBoard({
      kind,
      saved: { coordinates: false },
      position: START,
    });
    expect(hidden.coordinateLabels()).toBe(0);
    hidden.unmount();
  });

  test('marks the move just played unless the player turns it off', async () => {
    const marked = await openBoard({ kind, saved: {}, position: START });
    marked.play(AFTER_E4);
    expect(marked.layer()).toEqual(['last-move@e2', 'last-move@e4']);
    marked.unmount();
    const plain = await openBoard({
      kind,
      saved: { lastMove: false },
      position: START,
    });
    plain.play(AFTER_E4);
    expect(plain.layer()).toEqual([]);
    plain.unmount();
  });

  test('slides at the staged pace, quicker when fast, not at all when off', async () => {
    const staged = kind === 'puzzle-play' ? STAGED_MS : BOARD_OWN_MS;
    const speeds = [
      ['normal', staged],
      ['fast', FAST_SLIDE_MS],
    ] as const;
    for (const [animation, ms] of speeds) {
      const board = await openBoard({
        kind,
        saved: { animation },
        position: START,
        moveMs: STAGED_MS,
      });
      board.play(AFTER_E4);
      expect(board.slides).toEqual([ms]);
      board.unmount();
    }
    const still = await openBoard({
      kind,
      saved: { animation: 'off' },
      position: START,
      moveMs: STAGED_MS,
    });
    still.play(AFTER_E4);
    expect(still.slides).toEqual([]);
    still.unmount();
  });
});

describe('the chess puzzle play board', () => {
  test('marks where a picked piece can go unless the player turns it off', async () => {
    const hinted = await openBoard({
      kind: 'puzzle-play',
      saved: {},
      position: START,
    });
    hinted.activate('e2');
    expect(hinted.layer()).toContain('dot@e4');
    hinted.unmount();
    const bare = await openBoard({
      kind: 'puzzle-play',
      saved: { legalMoves: false },
      position: START,
    });
    bare.activate('e2');
    expect(bare.layer()).toEqual(['selected@e2']);
    bare.unmount();
  });

  test('keeps asking which piece a pawn becomes, whatever the queen preference', async () => {
    const board = await openBoard({
      kind: 'puzzle-play',
      saved: { autoQueen: true },
      position: '7k/P7/8/8/8/8/8/7K w - - 0 1',
    });
    board.activate('a7');
    board.activate('a8');
    expect(board.actions).toEqual([]);
    board.unmount();
  });
});
