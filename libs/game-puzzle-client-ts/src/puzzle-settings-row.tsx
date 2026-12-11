import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { SlidersHorizontalIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { Text } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import {
  feedAccessibleLabel,
  historyFilterLabel,
  targetLabel,
  themesSummary,
} from './puzzle-feed-words';
import type { PuzzleFeedSettingsModel } from './puzzle-play-screen-model';

const SEPARATOR = ' · ';

export type PuzzleSettingsRowProps = {
  readonly feed: PuzzleFeedSettingsModel;
  /** Rated puzzles left today; empty when unlimited. */
  readonly allowanceLabel: string;
  readonly compact?: boolean | undefined;
  readonly onOpen: () => void;
};

function ServedLine(props: PuzzleSettingsRowProps): JSX.Element {
  const themeLabel = (theme: string): string =>
    props.feed.themes?.label(theme) ?? theme;
  return (
    <>
      <Show when={props.feed.savedReady} fallback={' '}>
        <Text variant="inherit" testId="chess-puzzle-feed-target-label">
          {targetLabel(props.feed.saved, props.feed.savedTarget)}
        </Text>
        {SEPARATOR}
        <Text variant="inherit" testId="chess-puzzle-feed-history-label">
          {historyFilterLabel(props.feed.saved.historyFilter)}
        </Text>
        {SEPARATOR}
        <Text variant="inherit" testId="chess-puzzle-feed-themes-label">
          {themesSummary(props.feed.saved.themes, themeLabel)}
        </Text>
      </Show>
      <Show when={props.allowanceLabel.length > 0}>
        <Show when={props.feed.savedReady}>{SEPARATOR}</Show>
        <Text variant="inherit" testId="chess-puzzle-remaining-today">
          {props.allowanceLabel}
        </Text>
      </Show>
    </>
  );
}

export function savedFeedSpoken(feed: PuzzleFeedSettingsModel): string {
  return feedAccessibleLabel(
    feed.saved,
    feed.savedTarget,
    (theme) => feed.themes?.label(theme) ?? theme
  );
}

function CompactSettingsButton(
  props: PuzzleSettingsRowProps & { readonly spoken: string }
): JSX.Element {
  return (
    <Button
      title={
        <>
          <VisuallyHidden testId="chess-puzzle-feed-description">
            {props.spoken}
          </VisuallyHidden>
          <VisuallyHidden testId="chess-puzzle-feed-settings-label">
            <Trans>Puzzle settings</Trans>
          </VisuallyHidden>
          <VisuallyHidden>
            <ServedLine {...props} />
          </VisuallyHidden>
          <Trans>Settings</Trans>
        </>
      }
      icon={SlidersHorizontalIcon}
      intent="neutral"
      variant="outline"
      size="sm"
      flex="content"
      onClick={() => props.onOpen()}
      dataSet={{ testid: 'chess-puzzle-feed-summary' }}
    />
  );
}

/**
 * The one way to the puzzle settings: a row naming them, with what the
 * feed serves now as its value line. The whole feed is also said in words
 * for someone listening, first, so the row's name says everything it shows
 * (WCAG 2.5.3). Renders as an icon toolbar tile when `compact` is true.
 */
export function PuzzleSettingsRow(props: PuzzleSettingsRowProps): JSX.Element {
  const spoken = (): string =>
    [savedFeedSpoken(props.feed), props.allowanceLabel]
      .filter((part) => part.length > 0)
      .join(' ');
  return (
    <Show
      when={props.compact === true}
      fallback={
        <MenuRow
          dataSet={{ testid: 'chess-puzzle-feed-summary' }}
          onClick={() => props.onOpen()}
          leading={<SlidersHorizontalIcon size="md" />}
          iconTone="brand"
          title={
            <>
              <VisuallyHidden testId="chess-puzzle-feed-description">
                {spoken()}
              </VisuallyHidden>
              <Text variant="inherit" testId="chess-puzzle-feed-settings-label">
                <Trans>Puzzle settings</Trans>
              </Text>
            </>
          }
          caption={<ServedLine {...props} />}
        />
      }
    >
      <CompactSettingsButton {...props} spoken={spoken()} />
    </Show>
  );
}
