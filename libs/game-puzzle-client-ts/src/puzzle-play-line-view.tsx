import { GameCommandBar } from '@pkgs/game-ui-client-ts/game-command-bar';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ArrowLeftIcon } from '@pkgs/ui-root-client-ts/icons';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { PuzzleActionBar } from './puzzle-action-bar';
import { PuzzleMoveHistory } from './puzzle-move-history';
import type { PuzzleStageScreenViewProps } from './puzzle-play-screen-model';

/**
 * Under the line's board: once the puzzle is over, what its solve state
 * allows (the next puzzle, a retry); while it is being solved, the way
 * back to solving it.
 */
export function PuzzleLineActions(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  const mode = useLayoutMode();
  return (
    <StackVertical paddingX={mode() === 'wide' ? 'lg' : 'none'}>
      <Show
        when={props.stage === 'finished'}
        fallback={
          <GameCommandBar>
            <Button
              title={<Trans>Back to the puzzle</Trans>}
              icon={ArrowLeftIcon}
              intent="neutral"
              variant="outline"
              onClick={() => props.onBack()}
              dataSet={{ testid: 'chess-puzzle-line-close' }}
            />
          </GameCommandBar>
        }
      >
        <PuzzleActionBar
          status={props.status}
          hintStage={props.hintStage}
          canGoForward={props.canGoForward}
          onHint={props.onHint}
          onSolution={props.onSolution}
          onRetry={props.onRetry}
          onSkip={props.onSkip}
          onNext={props.onNext}
        />
      </Show>
    </StackVertical>
  );
}

/**
 * The `line` place's moves: the move list with its step and jump controls;
 * a sideways swipe over it steps too.
 */
export function PuzzleLineMoves(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  return (
    <PuzzleMoveHistory
      plies={props.line.plies}
      selectedSolveIdx={props.line.selectedSolveIdx}
      interactive={props.line.interactive}
      writing={props.line.writing}
      onSeek={props.line.onSeek}
      awaiting={props.line.awaiting}
      nav={props.line.nav}
    />
  );
}
