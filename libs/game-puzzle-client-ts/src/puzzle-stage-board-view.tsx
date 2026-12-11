import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { Match, Show, Switch } from 'solid-js';
import { PuzzleBoardFrame } from './puzzle-board-frame';
import { PuzzleLineActions, PuzzleLineMoves } from './puzzle-play-line-view';
import {
  PuzzleResultInfo,
  PuzzleResultRows,
  PuzzleResultSummary,
} from './puzzle-play-result-view';
import type { PuzzleStageScreenViewProps } from './puzzle-play-screen-model';
import {
  CompactLine,
  EarlierPosition,
  PuzzleSolveActions,
  SpectatorAllowance,
} from './puzzle-play-solve-view';

/**
 * The feed's three places with the board, on one frame so the board is the
 * same from one to the next: a puzzle's last move is still played (and
 * heard) as its result arrives, and opening the line never redraws it.
 *
 * - `play`: solve the puzzle. What the solve state allows, the line so far
 *   and the one row to the puzzle settings; a watcher gets the board, the
 *   status line and the line only.
 * - `line`: step through the moves played. The board takes no move here.
 * - `result`: how the finished puzzle went, the rating it made and what
 *   next, with rows on to the line and the puzzle settings.
 */
export function PuzzleStageBoardView(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  const place = (): string => props.place.screen;
  const mode = useLayoutMode();
  return (
    <PuzzleBoardFrame
      screenId="puzzle-stage"
      view={props}
      lead={
        <Show when={props.spectator}>
          <SpectatorAllowance label={props.allowanceLabel} />
        </Show>
      }
      positionNotice={
        <Show when={place() === 'play'}>
          <EarlierPosition {...props} />
        </Show>
      }
      info={
        <Switch>
          <Match when={place() === 'play'}>
            <CompactLine {...props} />
          </Match>
          <Match when={place() === 'line' && mode() === 'compact'}>
            <CompactLine {...props} stepping />
          </Match>
          <Match when={place() === 'result'}>
            <PuzzleResultInfo {...props} />
          </Match>
        </Switch>
      }
      actions={
        <Switch>
          <Match when={place() === 'play' && !props.spectator}>
            <PuzzleSolveActions {...props} />
          </Match>
          <Match when={place() === 'line'}>
            <PuzzleLineActions {...props} />
          </Match>
          <Match when={place() === 'result'}>
            <PuzzleResultSummary {...props} />
          </Match>
        </Switch>
      }
      timeline={
        <Switch>
          <Match when={place() === 'line'}>
            <PuzzleLineMoves {...props} />
          </Match>
          <Match when={place() === 'result'}>
            <PuzzleResultRows {...props} />
          </Match>
        </Switch>
      }
    />
  );
}
