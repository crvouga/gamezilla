import type { HintStage } from '@libs/game-puzzle-shared-ts/hint-stage';
import type { PuzzlePlayStatus } from '@libs/game-puzzle-shared-ts/play-attr';
import { PUZZLE_PLAY_STATUS } from '@libs/game-puzzle-shared-ts/play-attr';
import {
  ClearPuzzlePlay,
  RequestPuzzleHint,
  ResetPuzzlePlay,
  RevealPuzzleSolution,
  ShowPuzzleSolution,
  SkipPuzzlePlay,
} from '@libs/game-puzzle-shared-ts/play-messages';
import { useGameScreen } from '@libs/spaces-client-ts/use-game-screen';
import { useSpaceRoomDispatch } from '@libs/spaces-client-ts/use-space-room-selector';
import { useGameCuePort } from '@pkgs/turn-game-client-ts/game-cue-port';
import type { Accessor } from 'solid-js';
import { useIsPuzzleDriver } from './use-puzzle-space-role';

export function isUnfinishedPuzzleStatus(
  status: PuzzlePlayStatus | 'loading'
): boolean {
  return (
    status === PUZZLE_PLAY_STATUS.solving || status === PUZZLE_PLAY_STATUS.wrong
  );
}

export function isFinishedPuzzleStatus(
  status: PuzzlePlayStatus | 'loading'
): boolean {
  return (
    status === PUZZLE_PLAY_STATUS.solved ||
    status === PUZZLE_PLAY_STATUS.revealed ||
    status === PUZZLE_PLAY_STATUS.skipped ||
    status === PUZZLE_PLAY_STATUS.invalid
  );
}

type HandlersArgs = {
  puzzleId: Accessor<string>;
  status: Accessor<PuzzlePlayStatus | 'loading'>;
  hintStage: Accessor<HintStage>;
  onMoveRaw: (action: string) => void;
  setLastAction: (action: string) => void;
  appendUsedHint: () => Promise<void>;
  onRequestNext: () => void;
};

function useHintSolutionHandlers(args: {
  hintStage: Accessor<HintStage>;
  appendUsedHint: () => Promise<void>;
}): { onHint: () => void; onSolution: () => void } {
  const dispatch = useSpaceRoomDispatch();
  const cues = useGameCuePort();

  const onHint = (): void => {
    const hintStage = args.hintStage();
    cues.play('puzzle-hint');
    if (hintStage === 'none') {
      dispatch(RequestPuzzleHint({}));
      void args.appendUsedHint();
      return;
    }
    if (hintStage === 'highlight') {
      dispatch(RevealPuzzleSolution({}));
      return;
    }
    dispatch(ShowPuzzleSolution({}));
  };

  const onSolution = (): void => {
    dispatch(ShowPuzzleSolution({}));
  };

  return { onHint, onSolution };
}

export function usePuzzlePlayerHandlers(args: HandlersArgs): {
  onMove: (action: string) => void;
  onHint: () => void;
  onSolution: () => void;
  onRetry: () => void;
  onSkip: () => void;
  onNext: () => void;
  backToRoot: () => void;
} {
  const dispatch = useSpaceRoomDispatch();
  const gameScreen = useGameScreen();
  const drives = useIsPuzzleDriver();
  const { onHint, onSolution } = useHintSolutionHandlers({
    hintStage: args.hintStage,
    appendUsedHint: args.appendUsedHint,
  });

  const onMove = (action: string): void => {
    args.setLastAction(action);
    args.onMoveRaw(action);
  };

  const backToRoot = (): void => {
    if (drives() && !isUnfinishedPuzzleStatus(args.status())) {
      dispatch(ClearPuzzlePlay({}));
    }
    gameScreen.showChoices();
  };

  const onRetry = (): void => {
    dispatch(ResetPuzzlePlay({}));
  };

  const onSkip = (): void => {
    if (!isUnfinishedPuzzleStatus(args.status())) return;
    dispatch(SkipPuzzlePlay({}));
  };

  const nextRequestedForRef: { current: string | null } = { current: null };
  const onNext = (): void => {
    if (!isFinishedPuzzleStatus(args.status())) return;
    if (nextRequestedForRef.current === args.puzzleId()) return;
    nextRequestedForRef.current = args.puzzleId();
    dispatch(ClearPuzzlePlay({}));
    args.onRequestNext();
  };

  return {
    onMove,
    onHint,
    onSolution,
    onRetry,
    onSkip,
    onNext,
    backToRoot,
  };
}
