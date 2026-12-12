import { PuzzlePlayAttr } from '@libs/game-puzzle-shared-ts/play-attr';
import {
  RequestPuzzleHint,
  ResetPuzzlePlay,
  RevealPuzzleSolution,
  ShowPuzzleSolution,
  SkipPuzzlePlay,
  StepBackPuzzlePlay,
  SubmitPuzzleMove,
} from '@libs/game-puzzle-shared-ts/play-messages';
import { lineActions } from '@libs/game-puzzle-shared-ts/step';
import type {
  RoomCommandPayload,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';

export type PuzzleSessionCommand =
  | { readonly kind: 'move'; readonly action: string }
  | {
      readonly kind:
        | 'skip'
        | 'hint'
        | 'show-line'
        | 'solution'
        | 'step'
        | 'retry';
    };

export function puzzleSessionCommand(
  command: PuzzleSessionCommand
): RoomCommandPayload {
  switch (command.kind) {
    case 'move':
      return SubmitPuzzleMove({ uci: command.action });
    case 'skip':
      return SkipPuzzlePlay({});
    case 'hint':
      return RequestPuzzleHint({});
    case 'show-line':
      return ShowPuzzleSolution({});
    case 'solution':
      return RevealPuzzleSolution({});
    case 'step':
      return StepBackPuzzlePlay({});
    case 'retry':
      return ResetPuzzlePlay({});
  }
}

export type PuzzleSessionView = {
  readonly driverIdentity: string | null;
  readonly line: readonly string[];
  readonly solveIdx: number;
  readonly displayPosition: string | null;
};

export function readPuzzleSession(state: RoomState): PuzzleSessionView {
  return {
    driverIdentity: PuzzlePlayAttr.driverIdentity.from(state),
    line: lineActions(PuzzlePlayAttr.line.from(state)),
    solveIdx: PuzzlePlayAttr.solveIdx.from(state),
    displayPosition: PuzzlePlayAttr.displayPosition.from(state),
  };
}
