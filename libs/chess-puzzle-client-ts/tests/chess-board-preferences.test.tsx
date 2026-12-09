import { describe, expect, test } from 'bun:test';
import {
  type ChessBoardLook,
  CLASSROOM_LOOK,
  chessAnimation,
  chessAutoQueen,
  chessBoardLookProps,
  chessCoordinates,
  chessLastMove,
  chessLegalMoves,
  chessSlide,
  FAST_SLIDE_MS,
} from '../src/chess-board-preferences';

const STAGED = { animated: true, moveMs: null } as const;

function looking(overrides: Partial<ChessBoardLook>): ChessBoardLook {
  return { ...CLASSROOM_LOOK, ...overrides };
}

describe('the chess preferences', () => {
  test('keep today’s look by default and one name each on the device', () => {
    expect(chessCoordinates.default).toBe(true);
    expect(chessLastMove.default).toBe(true);
    expect(chessLegalMoves.default).toBe(true);
    expect(chessAutoQueen.default).toBe(false);
    expect(chessAnimation.default).toBe('normal');
    expect(String(chessCoordinates.storageKey)).toBe(
      'ui.prefs/game-chess-coordinates'
    );
    expect(String(chessAnimation.storageKey)).toBe(
      'ui.prefs/game-chess-animation'
    );
  });
});

describe('the props a chess board takes from the preferences', () => {
  test('are today’s board when nothing is changed', () => {
    expect(chessBoardLookProps(CLASSROOM_LOOK, STAGED)).toEqual({
      showCoordinates: true,
      highlightLastMove: true,
      highlightLegalMoves: true,
      autoPromoteQueen: false,
      animations: true,
      animationDurationMs: undefined,
    });
  });

  test('follow each preference on its own', () => {
    const base = chessBoardLookProps(CLASSROOM_LOOK, STAGED);
    expect(
      chessBoardLookProps(looking({ coordinates: () => false }), STAGED)
    ).toEqual({ ...base, showCoordinates: false });
    expect(
      chessBoardLookProps(looking({ lastMove: () => false }), STAGED)
    ).toEqual({ ...base, highlightLastMove: false });
    expect(
      chessBoardLookProps(looking({ legalMoves: () => false }), STAGED)
    ).toEqual({ ...base, highlightLegalMoves: false });
    expect(
      chessBoardLookProps(looking({ autoQueen: () => true }), STAGED)
    ).toEqual({ ...base, autoPromoteQueen: true });
    expect(
      chessBoardLookProps(looking({ animation: () => 'off' }), STAGED)
    ).toEqual({ ...base, animations: false });
  });
});

describe('a piece slide', () => {
  test('follows the saved speed within what the screen allows', () => {
    expect(chessSlide('normal', STAGED)).toEqual({
      animations: true,
      durationMs: undefined,
    });
    expect(chessSlide('fast', STAGED)).toEqual({
      animations: true,
      durationMs: FAST_SLIDE_MS,
    });
    expect(chessSlide('off', STAGED).animations).toBe(false);
    expect(chessSlide('normal', { animated: true, moveMs: 400 })).toEqual({
      animations: true,
      durationMs: 400,
    });
    expect(chessSlide('fast', { animated: true, moveMs: 40 }).durationMs).toBe(
      40
    );
    expect(chessSlide('fast', { animated: true, moveMs: 400 }).durationMs).toBe(
      FAST_SLIDE_MS
    );
    expect(chessSlide('normal', { animated: false, moveMs: null })).toEqual({
      animations: false,
      durationMs: undefined,
    });
  });
});
