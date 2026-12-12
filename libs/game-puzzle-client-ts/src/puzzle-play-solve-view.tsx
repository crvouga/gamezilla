import { PUZZLE_NAV_INTENT } from '@libs/game-puzzle-shared-ts/puzzle-nav';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { MoveStrip, MoveStripSlot } from '@pkgs/game-ui-client-ts/move-strip';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ChevronsRightIcon, ShareIcon } from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { PuzzleActionBar } from './puzzle-action-bar';
import { PuzzleMoveNavCommands } from './puzzle-move-history-nav';
import { HistoryPlyCluster } from './puzzle-move-history-ply';
import type { PuzzleStageScreenViewProps } from './puzzle-play-screen-model';
import { PuzzleShareLabel } from './puzzle-share-label';

/** What is left of the solver's rated allowance today. */
export function PuzzleAllowance(props: { label: string }): JSX.Element {
  return (
    <Show when={props.label.length > 0}>
      <StackVertical paddingX="md" paddingY="xs">
        <P
          variant="caption"
          tone="secondary"
          testId="chess-puzzle-remaining-today"
        >
          {props.label}
        </P>
      </StackVertical>
    </Show>
  );
}

function LatestMoveButton(props: PuzzleStageScreenViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <Button
      title={<Trans>Latest</Trans>}
      aria-label={t`Back to the latest move`}
      icon={ChevronsRightIcon}
      intent="neutral"
      variant="outline"
      size="sm"
      flex="content"
      onClick={() => props.line.nav.onNavigate(PUZZLE_NAV_INTENT.end)}
      dataSet={{ testid: 'chess-puzzle-return-live' }}
    />
  );
}

export function PuzzleShareButton(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  return (
    <Show when={props.share} keyed>
      {(link) => (
        <Button
          title={<PuzzleShareLabel short />}
          icon={ShareIcon}
          intent="neutral"
          variant="outline"
          size="sm"
          flex="content"
          onClick={() => link.onShare()}
          dataSet={{ testid: Handles.chessPuzzleShareLink }}
        />
      )}
    </Show>
  );
}

/** On a phone, the steps through the line, beside the solve actions. */
export function PuzzleLineSteps(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  const mode = useLayoutMode();
  return (
    <Show when={mode() === 'compact' && props.line.plies.length > 0}>
      <PuzzleMoveNavCommands nav={props.line.nav} />
    </Show>
  );
}

/**
 * What is done about the puzzle, as the solve state allows it
 * (`buildPuzzleActionBarPlan`). While the board shows an earlier move the
 * hint waits.
 */
export function PuzzleSolveActions(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  const mode = useLayoutMode();
  return (
    <StackVertical paddingX={mode() === 'wide' ? 'lg' : 'none'} gap="sm">
      <PuzzleActionBar
        status={props.status}
        hintStage={props.hintStage}
        canGoForward={props.canGoForward}
        onHint={props.onHint}
        onSolution={props.onSolution}
        onRetry={props.onRetry}
        onSkip={props.onSkip}
        onNext={props.onNext}
        beside={
          <>
            <PuzzleLineSteps {...props} />
            <Show when={props.canGoForward}>
              <LatestMoveButton {...props} />
            </Show>
            <PuzzleShareButton {...props} />
          </>
        }
      />
    </StackVertical>
  );
}

/**
 * Says to a listener that the board shows an earlier move. On screen the
 * line's highlighted move and the bar's "Latest" say it, so nothing is
 * added over the board and it never moves.
 */
export function EarlierPosition(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  return (
    <Show when={props.canGoForward && !props.spectator}>
      <VisuallyHidden role="status">
        <Trans>The board shows an earlier move.</Trans>
      </VisuallyHidden>
    </Show>
  );
}

/**
 * The line so far as one strip of moves in the row over the board; each
 * move is a step to it.
 */
export function CompactLine(props: PuzzleStageScreenViewProps): JSX.Element {
  const { t } = useLingui();
  const hasPlies = (): boolean => props.line.plies.length > 0;
  return (
    <StackHorizontal align="center" gap="sm" grow testId="chess-puzzle-moves">
      <StackVertical grow>
        <MoveStrip testId="chess-puzzle-move-history" overflow="scroll">
          <Show when={hasPlies()}>
            <For each={props.line.plies}>
              {(ply) => (
                <HistoryPlyCluster
                  ply={ply}
                  selectedSolveIdx={props.line.selectedSolveIdx}
                  interactive={props.line.interactive}
                  writing={props.line.writing}
                  onSeek={props.line.onSeek}
                />
              )}
            </For>
            <Show when={props.line.awaiting}>
              <MoveStripSlot
                label={t`Your move`}
                testId="chess-puzzle-move-slot"
              />
            </Show>
          </Show>
        </MoveStrip>
      </StackVertical>
    </StackHorizontal>
  );
}
