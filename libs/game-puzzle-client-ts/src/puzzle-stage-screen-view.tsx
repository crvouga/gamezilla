import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { PuzzleBoardFrame } from './puzzle-board-frame';
import { PuzzleLineMoves } from './puzzle-play-line-view';
import {
  PuzzleResultInfo,
  PuzzleResultSummary,
} from './puzzle-play-result-view';
import type { PuzzleStageScreenViewProps } from './puzzle-play-screen-model';
import {
  CompactLine,
  EarlierPosition,
  PuzzleSolveActions,
  SpectatorAllowance,
} from './puzzle-play-solve-view';
import { puzzleShowsResult } from './puzzle-status-line';

/**
 * The puzzle's Play screen: the board, the line played (steppable in
 * place), and once the puzzle is over its result and what next, on one
 * frame so the board is never redrawn. A watcher gets the board, the
 * status line and the line only.
 */
export function PuzzleStageScreenView(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  return (
    <StackVertical
      grow
      self="stretch"
      testId="chess-puzzle-play-screen"
    >
      {props.probe}
      <PuzzleBoardFrame
        screenId="puzzle-stage"
        view={props}
        lead={
          <Show when={props.spectator}>
            <SpectatorAllowance label={props.allowanceLabel} />
          </Show>
        }
        positionNotice={<EarlierPosition {...props} />}
        info={
          <Show
            when={puzzleShowsResult(props)}
            fallback={<CompactLine {...props} />}
          >
            <PuzzleResultInfo {...props} />
          </Show>
        }
        actions={
          <Show
            when={puzzleShowsResult(props)}
            fallback={
              <Show when={!props.spectator}>
                <PuzzleSolveActions {...props} />
              </Show>
            }
          >
            <PuzzleResultSummary {...props} />
          </Show>
        }
        timeline={<PuzzleLineMoves {...props} />}
      />
      {props.overlay}
    </StackVertical>
  );
}
