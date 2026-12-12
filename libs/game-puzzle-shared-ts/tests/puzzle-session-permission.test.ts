import { describe, expect, test } from 'bun:test';
import {
  ClearPuzzlePlay,
  ClearPuzzleRecommendation,
  ReclaimPuzzlePlay,
  RecommendPuzzleMove,
  ResetPuzzlePlay,
  SkipPuzzlePlay,
  StartPuzzlePlay,
  SubmitPuzzleMove,
} from '@libs/game-puzzle-shared-ts/play-messages';
import {
  SeekPuzzleReview,
  SelectReviewPuzzle,
} from '@libs/game-puzzle-shared-ts/puzzle-review-selection';
import { puzzleSessionCommandPermission } from '@libs/game-puzzle-shared-ts/puzzle-sessions';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { Increment } from '@libs/spaces-shared-ts/counter';

// regression: a guest could start or take over the host's puzzle
describe('who may drive a puzzle in a space', () => {
  test('starting, solving and taking over a puzzle is the host’s', () => {
    for (const command of [
      StartPuzzlePlay({ puzzleId: 'p', fen: 'f', moves: 'a b' }),
      ReclaimPuzzlePlay({}),
      SubmitPuzzleMove({ uci: 'e2e4' }),
      ResetPuzzlePlay({}),
      SkipPuzzlePlay({}),
      ClearPuzzlePlay({}),
    ])
      expect(puzzleSessionCommandPermission(command)?.key).toBe(
        PERMISSION.spacesLeadPuzzle
      );
  });

  test('the puzzle review is led by the host', () => {
    expect(
      puzzleSessionCommandPermission(
        SelectReviewPuzzle({ puzzleId: null, solveIdx: 0 })
      )?.key
    ).toBe(PERMISSION.spacesLeadPuzzle);
    expect(
      puzzleSessionCommandPermission(SeekPuzzleReview({ solveIdx: 1 }))?.key
    ).toBe(PERMISSION.spacesLeadPuzzle);
  });

  test('guests may still suggest a move and take their suggestion back', () => {
    expect(
      puzzleSessionCommandPermission(
        RecommendPuzzleMove({ from: 'e2', to: 'e4' })
      )
    ).toBeNull();
    expect(
      puzzleSessionCommandPermission(ClearPuzzleRecommendation({}))
    ).toBeNull();
  });

  test('other modules’ commands are not judged here', () => {
    expect(puzzleSessionCommandPermission(Increment({}))).toBeNull();
  });
});
