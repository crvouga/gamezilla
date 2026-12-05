import { buildPuzzleActionBarPlan } from '@libs/game-puzzle-shared-ts/action-bar-plan';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { t } from '@lingui/core/macro';
import { GameCommandBar } from '@pkgs/game-ui-client-ts/game-command-bar';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import {
  ArrowRightIcon,
  ListOrderedIcon,
  RotateCcwIcon,
  ShareIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createMemo, Match, Show, Switch } from 'solid-js';
import type { PuzzleStageScreenViewProps } from './puzzle-play-screen-model';
import { PuzzleRatingBadge } from './puzzle-rating-badge';
import { PuzzleSettingsRow } from './puzzle-settings-row';
import { PuzzleShareLabel } from './puzzle-share-label';
import { PuzzleSummaryCard } from './puzzle-summary-card';

function finishedAfterFailing(props: PuzzleStageScreenViewProps): boolean {
  return (
    props.status === 'solved' && props.result.completion?.outcome === 'failed'
  );
}

function ResultTitle(props: PuzzleStageScreenViewProps): JSX.Element {
  return (
    <Switch fallback={<Trans>Puzzle skipped</Trans>}>
      <Match when={finishedAfterFailing(props)}>
        <Trans>Attempt recorded as failed</Trans>
      </Match>
      <Match when={props.status === 'solved'}>
        <Text variant="inherit" tone="reward">
          <Trans>Puzzle solved!</Trans>
        </Text>
      </Match>
      <Match when={props.status === 'revealed'}>
        <Trans>Solution shown</Trans>
      </Match>
    </Switch>
  );
}

function ResultCaption(props: PuzzleStageScreenViewProps): JSX.Element {
  return (
    <Switch
      fallback={<Trans>You left this one. It stays in your game log.</Trans>}
    >
      <Match when={finishedAfterFailing(props)}>
        <Trans>
          This attempt already counts as failed, and finishing the line does not
          change that. A wrong move earns half credit toward your rating. Retry
          to solve it cleanly.
        </Trans>
      </Match>
      <Match when={props.status === 'solved'}>
        <Trans>You found every move of the line.</Trans>
      </Match>
      <Match when={props.status === 'revealed'}>
        <Trans>The attempt counts as failed. Step through the line.</Trans>
      </Match>
    </Switch>
  );
}

function ResultFacts(props: PuzzleStageScreenViewProps): JSX.Element {
  const themeLabel = (theme: string): string =>
    props.feed.themes?.label(theme) ?? theme;
  return (
    <StackHorizontal gap="sm">
      <Show when={props.result.puzzleRating > 0}>
        <PuzzleRatingBadge
          rating={props.result.puzzleRating}
          prefix={t`Puzzle`}
          testId={Handles.chessPuzzleBoardElo}
        />
      </Show>
      <Show when={props.result.themes.length > 0}>
        <Badge
          intent="neutral"
          label={props.result.themes.map(themeLabel).join(', ')}
          dataSet={{ testid: Handles.chessPuzzleFeedPuzzleThemes }}
        />
      </Show>
    </StackHorizontal>
  );
}

/** Onward from the result: the puzzle settings on wide screens. */
export function PuzzleResultRows(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  const mode = useLayoutMode();
  return (
    <Show when={mode() === 'wide'}>
      <StackVertical paddingX="lg">
        <MenuSection>
          <PuzzleSettingsRow
            feed={props.feed}
            allowanceLabel={props.allowanceLabel}
            onOpen={() => props.onOpen({ screen: 'feed' })}
          />
        </MenuSection>
      </StackVertical>
    </Show>
  );
}

function ResultLeadSecondary(
  props: PuzzleStageScreenViewProps & {
    readonly retryLeads: boolean;
    readonly offersNext: boolean;
    readonly offersRetry: boolean;
  }
): JSX.Element {
  return (
    <Show
      when={props.retryLeads}
      fallback={
        <Show when={props.offersRetry}>
          <Button
            title={<Trans>Retry</Trans>}
            icon={RotateCcwIcon}
            intent="neutral"
            variant="outline"
            size="sm"
            flex="content"
            onClick={() => props.onRetry()}
            dataSet={{ testid: Handles.chessPuzzleActionRetry }}
          />
        </Show>
      }
    >
      <Show when={props.offersNext}>
        <Button
          title={<Trans>Next</Trans>}
          icon={ArrowRightIcon}
          intent="neutral"
          variant="outline"
          size="sm"
          flex="content"
          onClick={() => props.onNext()}
          dataSet={{ testid: Handles.chessPuzzleSummaryNext }}
        />
      </Show>
    </Show>
  );
}

function ResultSecondaryActions(
  props: PuzzleStageScreenViewProps & {
    readonly retryLeads: boolean;
    readonly offersNext: boolean;
    readonly offersRetry: boolean;
  }
): JSX.Element {
  const mode = useLayoutMode();
  return (
    <>
      <ResultLeadSecondary {...props} />
      <Button
        title={<Trans>Moves</Trans>}
        icon={ListOrderedIcon}
        intent="neutral"
        variant="outline"
        size="sm"
        flex="content"
        onClick={() => props.onOpen({ screen: 'line' })}
        dataSet={{ testid: Handles.chessPuzzleSummaryClose }}
      />
      <Show when={props.share} keyed>
        {(link) => (
          <Button
            title={<PuzzleShareLabel state={link.state} short />}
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
      <Show when={mode() === 'compact'}>
        <PuzzleSettingsRow
          compact
          feed={props.feed}
          allowanceLabel={props.allowanceLabel}
          onOpen={() => props.onOpen({ screen: 'feed' })}
        />
      </Show>
    </>
  );
}

function ResultCommands(props: PuzzleStageScreenViewProps): JSX.Element {
  const slots = createMemo(() =>
    buildPuzzleActionBarPlan({
      status: props.status,
      hintStage: props.hintStage,
      canGoForward: props.canGoForward,
    })
  );
  const offers = (id: 'next' | 'retry'): boolean =>
    slots().some((slot) => slot.id === id);
  const retryLeads = (): boolean =>
    offers('retry') && finishedAfterFailing(props);
  return (
    <GameCommandBar
      primary={
        <WideResultCommand
          {...props}
          retryLeads={retryLeads()}
          offersNext={offers('next')}
        />
      }
    >
      <ResultSecondaryActions
        {...props}
        retryLeads={retryLeads()}
        offersNext={offers('next')}
        offersRetry={offers('retry')}
      />
    </GameCommandBar>
  );
}

function WideResultCommand(
  props: PuzzleStageScreenViewProps & {
    readonly retryLeads: boolean;
    readonly offersNext: boolean;
  }
): JSX.Element {
  return (
    <Show
      when={props.retryLeads}
      fallback={
        <Show when={props.offersNext}>
          <Button
            title={<Trans>Next puzzle</Trans>}
            size="md"
            fullWidth
            icon={ArrowRightIcon}
            onClick={() => props.onNext()}
            dataSet={{ testid: Handles.chessPuzzleSummaryNext }}
          />
        </Show>
      }
    >
      <Button
        title={<Trans>Retry</Trans>}
        size="md"
        fullWidth
        icon={RotateCcwIcon}
        onClick={() => props.onRetry()}
        dataSet={{ testid: Handles.chessPuzzleActionRetry }}
      />
    </Show>
  );
}

/**
 * The rating the finished puzzle made, in the one line over the board.
 */
export function PuzzleResultInfo(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  return (
    <StackHorizontal align="center" gap="md" shrink>
      <Show when={props.result.completion} keyed>
        {(completion) => (
          <PuzzleSummaryCard
            completion={completion}
            displayRating={props.result.displayRating}
            provisional={props.result.provisional}
          />
        )}
      </Show>
      <ResultFacts {...props} />
    </StackHorizontal>
  );
}

/**
 * The `result` place, under the board that keeps the puzzle's last move:
 * how it went (solved, the solution shown, skipped), the rating it made,
 * and what next. The status line over the board carries the coach's words
 * about it, and what the attempt did to the rating when it has no rated
 * summary (a skip).
 */
export function PuzzleResultSummary(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  const mode = useLayoutMode();
  return (
    <StackVertical
      paddingX={mode() === 'wide' ? 'lg' : 'none'}
      gap={mode() === 'wide' ? 'lg' : 'sm'}
      dataSet={{ testid: Handles.chessPuzzleSummary, outcome: props.status }}
    >
      <VisuallyHidden>
        <H2 size="heading">
          <ResultTitle {...props} />
        </H2>
      </VisuallyHidden>
      <Show
        when={finishedAfterFailing(props)}
        fallback={
          <VisuallyHidden>
            <ResultCaption {...props} />
          </VisuallyHidden>
        }
      >
        <P variant="caption" tone="secondary">
          <ResultCaption {...props} />
        </P>
      </Show>
      <ResultCommands {...props} />
    </StackVertical>
  );
}
