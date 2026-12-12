import { GameCommandBar } from '@pkgs/game-ui-client-ts/game-action-bar';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ArrowLeftIcon } from '@pkgs/ui-root-client-ts/icons';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { PuzzleActionBar } from './puzzle-action-bar';
import { PuzzleMoveHistory } from './puzzle-move-history';
import { PuzzleMoveNavCommands } from './puzzle-move-history-nav';
import type { PuzzleStageScreenViewProps } from './puzzle-play-screen-model';

/**
 * Under the line's board: once the puzzle is over, what its solve state
 * allows (the next puzzle, a retry); while it is being solved, the way
 * back to solving it. A phone steps through the moves from here too, so
 * the line costs the board no room.
 */
export function PuzzleLineActions(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  const { t } = useLingui();
  const mode = useLayoutMode();
  const steps = (): JSX.Element => (
    <Show when={mode() === 'compact' && !props.line.nav.directBoard}>
      <PuzzleMoveNavCommands nav={props.line.nav} />
    </Show>
  );
  return (
    <StackVertical paddingX={mode() === 'wide' ? 'lg' : 'none'}>
      <Show
        when={props.stage === 'finished'}
        fallback={
          <GameCommandBar>
            <Button
              title={
                mode() === 'compact' ? (
                  <Trans>Puzzle</Trans>
                ) : (
                  <Trans>Back to the puzzle</Trans>
                )
              }
              aria-label={t`Back to the puzzle`}
              icon={ArrowLeftIcon}
              intent="neutral"
              variant="outline"
              size="sm"
              flex="content"
              onClick={() => props.onBack()}
              dataSet={{ testid: 'chess-puzzle-line-close' }}
            />
            {steps()}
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
          beside={steps()}
        />
      </Show>
    </StackVertical>
  );
}

/**
 * The `line` place's moves on a wide screen: the move list with its step
 * and jump controls; a sideways swipe over it steps too. A phone lists the
 * moves in the row over the board instead (`CompactLine`).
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
