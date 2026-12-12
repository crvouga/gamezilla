import { chessPuzzleLastMove } from '@libs/chess-puzzle-shared-ts/last-move';
import type { PuzzleBoardProps } from '@libs/game-puzzle-client-ts/puzzle-client';
import { ChessBoard } from '@pkgs/chess-board-root-client-ts/chess-board';
import { formatUci } from '@pkgs/chess-rules-shared-ts/uci';
import { requireTwoPlayerSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { useThemeLayout } from '@pkgs/ui-root-client-ts/theme-context';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import {
  chessBoardLookProps,
  useChessBoardLook,
} from './chess-board-preferences';
import { puzzleBoardArrows } from './puzzle-board-arrows';
import { puzzleBoardFeedback } from './puzzle-board-feedback';

function PlayBoard(props: PuzzleBoardProps): JSX.Element {
  const mode = useLayoutMode();
  const layout = useThemeLayout();
  const look = useChessBoardLook();
  const shown = () => chessBoardLookProps(look, props);
  return (
    <ChessBoard
      guidancePlacement="after"
      dataSet={{ testid: props.testId }}
      onBrowse={props.onBrowse}
      fen={props.position}
      fenSyncKey={props.syncKey}
      orientation={requireTwoPlayerSide(props.orientation)}
      interactive={props.interactive}
      onMove={(move) => props.onAction(formatUci(move))}
      {...shown()}
      sound={undefined}
      autoPromoteQueen={false}
      showGuidance={layout.breakpoint() !== 'mobile'}
      guidanceDetail={mode() === 'wide' ? 'full' : 'keyboard'}
      lastMove={chessPuzzleLastMove(props.lastAction)}
      cellFeedback={puzzleBoardFeedback(props.marks)}
      arrows={puzzleBoardArrows({
        solution: props.marks.solution,
        suggestions: props.suggestions,
      })}
    />
  );
}

function ReviewBoard(props: PuzzleBoardProps): JSX.Element {
  const look = useChessBoardLook();
  const shown = () =>
    chessBoardLookProps(look, { animated: props.animated, moveMs: null });
  return (
    <ChessBoard
      fitSquare
      dataSet={{ testid: props.testId }}
      onBrowse={props.onBrowse}
      fen={props.position}
      fenSyncKey={props.syncKey}
      orientation={requireTwoPlayerSide(props.orientation)}
      interactive={false}
      {...shown()}
      sound={undefined}
      autoPromoteQueen={false}
    />
  );
}

/**
 * Chess's board for the platform's puzzle screens, its coordinates inside
 * the squares, filling the
 * well the screen measured: in `play` the solver's
 * moves (reported in UCI, never auto-queened), a hint's square outline, a wrong
 * move's cross and the solution and suggestions as arrows; in `review` a
 * read-only position stepping through the line.
 */
export function ChessPuzzleBoard(props: PuzzleBoardProps): JSX.Element {
  return (
    <Show when={props.mode === 'play'} fallback={<ReviewBoard {...props} />}>
      <PlayBoard {...props} />
    </Show>
  );
}
