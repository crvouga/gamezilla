import { describe, expect, test } from 'bun:test';
import { PuzzlePlayAttr } from '@libs/game-puzzle-shared-ts/play-attr';
import {
  ClearPuzzlePlay,
  ClearPuzzleRecommendation,
  RecommendPuzzleMove,
  RequestPuzzleHint,
  ResetPuzzlePlay,
  RevealPuzzleSolution,
  SeekPuzzlePlay,
  SkipPuzzlePlay,
  StepBackPuzzlePlay,
  StepForwardPuzzlePlay,
} from '@libs/game-puzzle-shared-ts/play-messages';
import { PUZZLE_MAX_RECOMMENDATIONS } from '@libs/game-puzzle-shared-ts/recommendations';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import { forEveryTurnGame } from '../game-suite';
import { apply, GUEST, idleSession, send, started } from './puzzle-room';
import {
  errorOf,
  type PuzzleContext,
  puzzleContext,
  solutionCellsOf,
} from './puzzle-session-context';

function watcherControls({ long, layout }: PuzzleContext): void {
  test('a watcher is refused every control and the session is untouched', () => {
    const state = started(long);
    const before = JSON.stringify(state);
    for (const payload of [
      RequestPuzzleHint({}),
      RevealPuzzleSolution({}),
      StepBackPuzzlePlay({}),
      StepForwardPuzzlePlay({}),
      SeekPuzzlePlay({ solveIdx: layout.start }),
      ResetPuzzlePlay({}),
      ClearPuzzlePlay({}),
      SkipPuzzlePlay({}),
    ]) {
      expect(send(state, payload, GUEST).ok).toBe(false);
      expect(JSON.stringify(state)).toBe(before);
    }
  });
}

function watcherSuggestions(x: PuzzleContext): void {
  const { long, first, move } = x;
  test('a watcher suggests a move by its cells while the host solves, and clears it', () => {
    const cells = solutionCellsOf(x);
    expect(
      errorOf(send(idleSession(), RecommendPuzzleMove(cells), GUEST))
    ).toBe(ROOM_ERROR_TYPE.conflict);
    const state = apply(started(long), RecommendPuzzleMove(cells), GUEST);
    expect(PuzzlePlayAttr.recommendations.from(state)).toEqual({
      [GUEST]: { ...cells, seq: 1 },
    });
    expect(
      PuzzlePlayAttr.recommendations.from(
        apply(state, ClearPuzzleRecommendation({}), GUEST)
      )
    ).toEqual({});
    expect(
      send(
        started(long),
        RecommendPuzzleMove({ from: 'not-a-cell', to: cells.to }),
        GUEST
      ).ok
    ).toBe(false);
  });

  test('the oldest suggestion gives way at the cap, and the host moving clears them all', () => {
    let state = started(long);
    for (let i = 0; i <= PUZZLE_MAX_RECOMMENDATIONS; i += 1)
      state = apply(
        state,
        RecommendPuzzleMove(solutionCellsOf(x)),
        `guest-${i}`
      );
    const map = PuzzlePlayAttr.recommendations.from(state);
    expect(Object.keys(map)).toHaveLength(PUZZLE_MAX_RECOMMENDATIONS);
    expect(map['guest-0']).toBeUndefined();
    expect(
      PuzzlePlayAttr.recommendations.from(apply(state, move(first)))
    ).toEqual({});
  });
}

function watchers(x: PuzzleContext): void {
  describe('watchers', () => {
    watcherControls(x);
    watcherSuggestions(x);
  });
}

forEveryTurnGame(import.meta.path, (game) => {
  watchers(puzzleContext(game));
});
