import { puzzleLineLayout } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { PuzzleGame } from './puzzle-setup';
import { positionAt } from './puzzle-setup';
import { lineActions } from './step';

function positionAtSolveIdx(
  game: PuzzleGame,
  args: { position: string; moves: string; solveIdx: number }
): string | null {
  return positionAt(
    game,
    args.position,
    lineActions(args.moves),
    args.solveIdx
  );
}

export const PUZZLE_OPENING_PREVIEW_MS = 500;
export const PUZZLE_REPLY_PREVIEW_MS = 400;
export const PUZZLE_SOLUTION_STEP_MS = 600;
export const PUZZLE_PIECE_MOVE_MS = 150;
export const PUZZLE_OPPONENT_UNLOCK_BUFFER_MS = 80;

export type OpponentStageFrame = {
  readonly position: string;
  readonly atMs: number;
};

export type OpponentStagePlan =
  | { readonly kind: 'snap'; readonly boardPosition: string }
  | {
      readonly kind: 'animate';
      readonly fromPosition: string;
      readonly frames: readonly OpponentStageFrame[];
    };

type StageArgs = {
  game: PuzzleGame;
  replacingPuzzle: boolean;
  startPosition: string;
  moves: string;
  displayPosition: string;
  solveIdx: number;
  furthestSolveIdx: number;
  prevSolveIdx: number;
  prevFurthestSolveIdx: number;
  revealed: boolean;
};

function isFreshOpening(args: StageArgs): boolean {
  return args.solveIdx === 1 && args.furthestSolveIdx === 1;
}

function wasAlreadyAtOpening(args: StageArgs): boolean {
  return args.prevSolveIdx === 1 && args.prevFurthestSolveIdx === 1;
}

function hasNewProgress(args: StageArgs): boolean {
  return (
    args.furthestSolveIdx === args.solveIdx &&
    args.furthestSolveIdx > args.prevFurthestSolveIdx
  );
}

function planOpeningAnimate(args: StageArgs): OpponentStagePlan | null {
  if (puzzleLineLayout(args.game.puzzles).solverStep === 1) return null;
  if (!isFreshOpening(args) || wasAlreadyAtOpening(args)) return null;
  if (
    args.startPosition.length === 0 ||
    args.startPosition === args.displayPosition
  ) {
    return null;
  }
  return {
    kind: 'animate',
    fromPosition: args.startPosition,
    frames: [
      {
        position: args.displayPosition,
        atMs: args.replacingPuzzle ? 0 : PUZZLE_OPENING_PREVIEW_MS,
      },
    ],
  };
}

function planReplyAnimate(args: StageArgs): OpponentStagePlan | null {
  if (puzzleLineLayout(args.game.puzzles).solverStep === 1) return null;
  if (args.revealed || !hasNewProgress(args)) return null;
  if (args.solveIdx !== args.prevSolveIdx + 2) return null;
  const fromPosition = positionAtSolveIdx(args.game, {
    position: args.startPosition,
    moves: args.moves,
    solveIdx: args.solveIdx - 1,
  });
  if (fromPosition === null || fromPosition === args.displayPosition)
    return null;
  return {
    kind: 'animate',
    fromPosition,
    frames: [{ position: args.displayPosition, atMs: PUZZLE_REPLY_PREVIEW_MS }],
  };
}

function planSolutionAnimate(args: StageArgs): OpponentStagePlan | null {
  if (!args.revealed || !hasNewProgress(args)) return null;
  if (
    args.prevSolveIdx < puzzleLineLayout(args.game.puzzles).start ||
    args.prevSolveIdx >= args.solveIdx
  )
    return null;
  const reachedAt = (solveIdx: number): string | null =>
    positionAtSolveIdx(args.game, {
      position: args.startPosition,
      moves: args.moves,
      solveIdx,
    });
  const fromPosition = reachedAt(args.prevSolveIdx);
  if (fromPosition === null) return null;
  const frames: OpponentStageFrame[] = [];
  for (let idx = args.prevSolveIdx + 1; idx <= args.solveIdx; idx += 1) {
    const position = reachedAt(idx);
    if (position === null) return null;
    frames.push({
      position,
      atMs: (idx - args.prevSolveIdx) * PUZZLE_SOLUTION_STEP_MS,
    });
  }
  return { kind: 'animate', fromPosition, frames };
}

export function planOpponentStage(args: StageArgs): OpponentStagePlan {
  if (args.displayPosition.length === 0) {
    return { kind: 'snap', boardPosition: args.displayPosition };
  }
  return (
    planSolutionAnimate(args) ??
    planOpeningAnimate(args) ??
    planReplyAnimate(args) ?? {
      kind: 'snap',
      boardPosition: args.displayPosition,
    }
  );
}
