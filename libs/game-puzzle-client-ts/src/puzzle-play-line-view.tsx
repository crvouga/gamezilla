import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { PuzzleMoveHistory } from './puzzle-move-history';
import type { PuzzleStageScreenViewProps } from './puzzle-play-screen-model';

/**
 * The line's moves on a wide screen: the move list with its step and jump
 * controls; a sideways swipe over it steps too. A phone lists the moves in
 * the row over the board instead (`CompactLine`).
 */
export function PuzzleLineMoves(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  const mode = useLayoutMode();
  return (
    <Show when={mode() === 'wide'}>
      <PuzzleMoveHistory
        plies={props.line.plies}
        selectedSolveIdx={props.line.selectedSolveIdx}
        interactive={props.line.interactive}
        writing={props.line.writing}
        onSeek={props.line.onSeek}
        awaiting={props.line.awaiting}
        nav={props.line.nav}
      />
    </Show>
  );
}
