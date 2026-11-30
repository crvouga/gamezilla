/**
 * What chess supplies to the platform's puzzle screens: its board, its
 * coach and the companion that speaks the attempt, its Lichess themes, its
 * notations and its sounds.
 */
import {
  CHESS_MOVE_NOTATIONS,
  chessMoveNotationOf,
  chessMoveNumber,
  formatSanNotation,
} from '@libs/chess-puzzle-shared-ts/chess-puzzle-notation';
import { formatChessPuzzleThemeLabel } from '@libs/chess-puzzle-shared-ts/chess-puzzle-theme-label';
import { CHESS_PUZZLE_THEMES } from '@libs/chess-puzzle-shared-ts/chess-puzzle-themes';
import { puzzleCommentary } from '@libs/chess-puzzle-shared-ts/puzzle-commentary';
import type {
  GamePuzzlesClient,
  PuzzleAttempt,
} from '@libs/game-puzzle-client-ts/puzzle-client';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { requireTwoPlayerSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import { chessCatalogueCopy } from './chess-catalogue-copy';
import { useChessPuzzleFeedback } from './use-chess-puzzle-feedback';

const ChessPuzzleBoard = deferredComponent(
  () => import('./chess-puzzle-board'),
  'ChessPuzzleBoard'
);
const ChessPuzzleAnnouncement = deferredComponent(
  () => import('./chess-puzzle-announcement'),
  'ChessPuzzleAnnouncement'
);

/** The attempt's moves said in words, for someone listening to the app. */
function ChessPuzzleCompanion(props: {
  readonly attempt: PuzzleAttempt;
}): JSX.Element {
  return (
    <ChessPuzzleAnnouncement
      status={props.attempt.status}
      moves={props.attempt.line}
      solveIdx={props.attempt.solveIdx}
      solverSide={() => requireTwoPlayerSide(props.attempt.solverSide())}
      hintStage={props.attempt.hintStage}
      fen={props.attempt.position}
      hintSquare={props.attempt.hintFrom}
    />
  );
}

export const chessPuzzlesClient: GamePuzzlesClient = {
  Board: ChessPuzzleBoard,
  boardSizing: 'width',
  coach: (attempt) =>
    puzzleCommentary({
      puzzleId: attempt.puzzleId(),
      fen: attempt.position(),
      status: attempt.status(),
      attemptFailed: attempt.completion()?.outcome === 'failed',
      solveIdx: attempt.solveIdx(),
      layoutKey: attempt.layoutKey(),
      wrongUci: attempt.wrongAction(),
      hint: attempt.hintStage(),
      opponentReplying: attempt.opponentReplying(),
      viewingHistory: attempt.viewingHistory(),
    }),
  Companion: ChessPuzzleCompanion,
  themes: { choices: CHESS_PUZZLE_THEMES, label: formatChessPuzzleThemeLabel },
  notation: {
    choices: CHESS_MOVE_NOTATIONS,
    format: (label, notation) =>
      formatSanNotation(label, chessMoveNotationOf(notation)),
    moveNumber: chessMoveNumber,
  },
  useFeedback: useChessPuzzleFeedback,
  catalogue: chessCatalogueCopy,
};
