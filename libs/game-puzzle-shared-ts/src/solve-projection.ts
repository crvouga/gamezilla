import type { PuzzlePlayStatus } from './play-attr';
import { PUZZLE_PLAY_STATUS } from './play-attr';
import type { PuzzleGame } from './puzzle-setup';
import { playPuzzleAction } from './puzzle-setup';
import type { SolveStatus } from './solve-status';
import { lineActions } from './step';

export function projectSolveStatus(args: {
  roomStatus: PuzzlePlayStatus;
  roomPuzzleId: string | null;
  puzzleId: string;
}): SolveStatus {
  if (
    args.roomStatus === PUZZLE_PLAY_STATUS.idle ||
    args.roomPuzzleId !== args.puzzleId
  ) {
    return 'loading';
  }
  return args.roomStatus;
}

export function nextSolutionAction(args: {
  status: SolveStatus;
  moves: string;
  solveIdx: number;
}): string | null {
  if (args.status !== 'solving') return null;
  return lineActions(args.moves)[args.solveIdx] ?? null;
}

export function projectBoardPosition(
  game: PuzzleGame,
  args: {
    status: SolveStatus;
    position: string | null;
    wrongAction: string | null;
  }
): string | null {
  if (
    args.status !== 'wrong' ||
    args.position === null ||
    args.wrongAction === null
  ) {
    return args.position;
  }
  const played = playPuzzleAction(game, args.position, args.wrongAction);
  return played?.played.position ?? args.position;
}
