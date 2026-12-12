import type { HintStage } from '@libs/game-puzzle-shared-ts/hint-stage';
import { hintStageFromRoom } from '@libs/game-puzzle-shared-ts/hint-stage';
import type { PuzzlePlayStatus } from '@libs/game-puzzle-shared-ts/play-attr';
import { puzzleNavFromState } from '@libs/game-puzzle-shared-ts/puzzle-nav';
import { lineLength } from '@libs/game-puzzle-shared-ts/step';
import { puzzleLineLayout } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { type Accessor, createMemo } from 'solid-js';
import { usePuzzleGame } from './puzzle-game-context';
import { usePuzzlePlayerEffects } from './use-puzzle-player-effects';
import { usePuzzlePlayerHandlers } from './use-puzzle-player-handlers';
import { useIsPuzzleDriver } from './use-puzzle-space-role';

type ControlsArgs = {
  puzzleId: Accessor<string>;
  moves: Accessor<string>;
  solveIdx: Accessor<number>;
  furthestSolveIdx: Accessor<number>;
  status: Accessor<PuzzlePlayStatus | 'loading'>;
  hintFrom: Accessor<string | null>;
  solutionRevealed: Accessor<boolean>;
  onMoveRaw: (action: string) => void;
  setLastAction: (action: string) => void;
  appendUsedHint: () => Promise<void>;
  onRequestNext: () => void;
};

export function usePuzzlePlayerControls(args: ControlsArgs): {
  hintStage: Accessor<HintStage>;
  atFrontier: Accessor<boolean>;
  canGoForward: Accessor<boolean>;
  onMove: (action: string) => void;
  onHint: () => void;
  onSolution: () => void;
  onRetry: () => void;
  onSkip: () => void;
  onNext: () => void;
  backToRoot: () => void;
} {
  const firstSolveIdx = usePlayFeedback(args);
  const hintStage = createMemo(() =>
    hintStageFromRoom({
      status: args.status(),
      expectedFromSquare: args.hintFrom(),
      solutionRevealed: args.solutionRevealed(),
    })
  );
  const nav = createMemo(() =>
    puzzleNavFromState({
      status: args.status(),
      solveIdx: args.solveIdx(),
      furthestSolveIdx: args.furthestSolveIdx(),
      moves: args.moves(),
      firstSolveIdx,
    })
  );
  const handlers = usePuzzlePlayerHandlers({
    puzzleId: args.puzzleId,
    status: args.status,
    hintStage,
    onMoveRaw: args.onMoveRaw,
    setLastAction: args.setLastAction,
    appendUsedHint: args.appendUsedHint,
    onRequestNext: args.onRequestNext,
  });
  return {
    hintStage,
    atFrontier: () => nav().atFrontier,
    canGoForward: () => nav().canGoForward,
    onMove: handlers.onMove,
    onHint: handlers.onHint,
    onSolution: handlers.onSolution,
    onRetry: handlers.onRetry,
    onSkip: handlers.onSkip,
    onNext: handlers.onNext,
    backToRoot: handlers.backToRoot,
  };
}

function usePlayFeedback(args: ControlsArgs) {
  const { start: firstSolveIdx, solverStep } = puzzleLineLayout(
    usePuzzleGame().game.puzzles
  );
  const driver = useIsPuzzleDriver();
  usePuzzlePlayerEffects({
    canCoach: () => driver() && !args.solutionRevealed(),
    sequence: () => lineLength(args.moves()) > firstSolveIdx + solverStep,
    puzzleId: args.puzzleId,
    solveIdx: args.furthestSolveIdx,
    status: args.status,
  });
  return firstSolveIdx;
}
