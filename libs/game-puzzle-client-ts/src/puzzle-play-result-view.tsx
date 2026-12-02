import { buildPuzzleActionBarPlan } from '@libs/game-puzzle-shared-ts/action-bar-plan';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { t } from '@lingui/core/macro';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import {
  ChevronRightIcon,
  ChevronsRightIcon,
  ListOrderedIcon,
  RotateCcwIcon,
  ShareIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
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

/** Onward from the result: the line on the board, and the puzzle settings. */
export function PuzzleResultRows(
  props: PuzzleStageScreenViewProps
): JSX.Element {
  return (
    <StackVertical paddingX="lg">
      <MenuSection>
        <PuzzleSettingsRow
          feed={props.feed}
          allowanceLabel={props.allowanceLabel}
          onOpen={() => props.onOpen({ screen: 'feed' })}
        />
      </MenuSection>
    </StackVertical>
  );
}

function LabeledGlyph(props: {
  readonly label: JSX.Element;
  readonly icon: typeof RotateCcwIcon;
  readonly onPress: () => void;
  readonly testid: string;
}): JSX.Element {
  const Icon = props.icon;
  return (
    <Pressable
      direction="vertical"
      align="center"
      shape="control"
      onPress={() => props.onPress()}
      testId={props.testid}
    >
      <StackVertical
        align="center"
        justify="center"
        width="auto"
        minHeight="row"
        paddingX="sm"
      >
        <Icon />
      </StackVertical>
      <Text variant="caption" tone="secondary">
        {props.label}
      </Text>
    </Pressable>
  );
}

function ResultCommandLayout(props: {
  readonly glyphs: JSX.Element;
  readonly wide: JSX.Element;
}): JSX.Element {
  return (
    <StackVertical gap="sm">
      {props.wide}
      <StackHorizontal gap="md" align="center" justify="evenly">
        {props.glyphs}
      </StackHorizontal>
    </StackVertical>
  );
}

function ResultGlyphs(
  props: PuzzleStageScreenViewProps & {
    readonly retryLeads: boolean;
    readonly offersRetry: boolean;
    readonly offersNext: boolean;
  }
): JSX.Element {
  return (
    <>
      <>
        <Show
          when={props.retryLeads}
          fallback={
            <Show when={props.offersRetry}>
              <LabeledGlyph
                label={<Trans>Retry</Trans>}
                icon={RotateCcwIcon}
                onPress={() => props.onRetry()}
                testid={Handles.chessPuzzleActionRetry}
              />
            </Show>
          }
        >
          <Show when={props.offersNext}>
            <LabeledGlyph
              label={<Trans>Next</Trans>}
              icon={ChevronsRightIcon}
              onPress={() => props.onNext()}
              testid={Handles.chessPuzzleSummaryNext}
            />
          </Show>
        </Show>
        <LabeledGlyph
          label={<Trans>Moves</Trans>}
          icon={ListOrderedIcon}
          onPress={() => props.onOpen({ screen: 'line' })}
          testid={Handles.chessPuzzleSummaryClose}
        />
        <Show when={props.share} keyed>
          {(link) => (
            <LabeledGlyph
              label={<PuzzleShareLabel state={link.state} short />}
              icon={ShareIcon}
              onPress={() => link.onShare()}
              testid={Handles.chessPuzzleShareLink}
            />
          )}
        </Show>
      </>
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
    <ResultCommandLayout
      glyphs={
        <ResultGlyphs
          {...props}
          retryLeads={retryLeads()}
          offersRetry={offers('retry')}
          offersNext={offers('next')}
        />
      }
      wide={
        <WideResultCommand
          {...props}
          retryLeads={retryLeads()}
          offersNext={offers('next')}
        />
      }
    />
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
            size="lg"
            fullWidth
            endIcon={<ChevronRightIcon />}
            onClick={() => props.onNext()}
            dataSet={{ testid: Handles.chessPuzzleSummaryNext }}
          />
        </Show>
      }
    >
      <Button
        title={<Trans>Retry</Trans>}
        size="lg"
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
    <StackHorizontal align="center" gap="md">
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
  return (
    <StackVertical
      paddingX="lg"
      gap="lg"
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
