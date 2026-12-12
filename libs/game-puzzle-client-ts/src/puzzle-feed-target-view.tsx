import type { PuzzleFeedMode } from '@libs/game-puzzle-shared-ts/feed-config';
import {
  clampPuzzleFeedAutoOffset,
  clampPuzzleFeedRating,
  PUZZLE_FEED_AUTO_OFFSET_MAX,
  PUZZLE_FEED_AUTO_OFFSET_MIN,
  PUZZLE_FEED_AUTO_OFFSET_STEP,
  PUZZLE_FEED_RATING_MAX,
  PUZZLE_FEED_RATING_MIN,
} from '@libs/game-puzzle-shared-ts/feed-config';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { t } from '@lingui/core/macro';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { NumberStepper } from '@pkgs/ui-root-client-ts/number-stepper';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type { PuzzleFeedSettingsModel } from './puzzle-play-screen-model';

const CUSTOM_RATING_STEP = 50;

type FeedProps = { readonly feed: PuzzleFeedSettingsModel };

function TargetMode(props: FeedProps): JSX.Element {
  const rating = (): string =>
    props.feed.profileRating > 0 ? String(props.feed.profileRating) : '—';
  const choose = (mode: PuzzleFeedMode): void => props.feed.onChange({ mode });
  return (
    <MenuSection title={<Trans>Target rating</Trans>}>
      <MenuRow
        title={<Trans>Automatic</Trans>}
        caption={<Trans>Your rating ({rating()}), plus an offset.</Trans>}
        selected={props.feed.config.mode === 'auto'}
        hideChevron
        onClick={() => choose('auto')}
        dataSet={{ testid: Handles.chessPuzzleFeedModeSegment('auto') }}
      />
      <MenuRow
        title={<Trans>Custom</Trans>}
        caption={<Trans>A fixed rating you choose.</Trans>}
        selected={props.feed.config.mode === 'custom'}
        hideChevron
        onClick={() => choose('custom')}
        dataSet={{ testid: Handles.chessPuzzleFeedModeSegment('custom') }}
      />
    </MenuSection>
  );
}

function TargetStepper(props: FeedProps): JSX.Element {
  return (
    <Show
      when={props.feed.config.mode === 'auto'}
      fallback={
        <NumberStepper
          label={t`Target rating`}
          value={props.feed.config.customRating}
          onChange={(rating) =>
            props.feed.onChange({ customRating: clampPuzzleFeedRating(rating) })
          }
          min={PUZZLE_FEED_RATING_MIN}
          max={PUZZLE_FEED_RATING_MAX}
          step={CUSTOM_RATING_STEP}
          dataSet={{ testid: 'chess-puzzle-feed-custom-rating' }}
        />
      }
    >
      <StackVertical gap="sm">
        <NumberStepper
          label={t`Rating offset`}
          value={props.feed.config.autoOffset}
          onChange={(offset) =>
            props.feed.onChange({
              autoOffset: clampPuzzleFeedAutoOffset(offset),
            })
          }
          min={PUZZLE_FEED_AUTO_OFFSET_MIN}
          max={PUZZLE_FEED_AUTO_OFFSET_MAX}
          step={PUZZLE_FEED_AUTO_OFFSET_STEP}
          dataSet={{ testid: 'chess-puzzle-feed-offset' }}
        />
        <P variant="caption" testId={Handles.chessPuzzleFeedTarget}>
          <Trans>Target rating: {props.feed.target}</Trans>
        </P>
      </StackVertical>
    </Show>
  );
}

/**
 * The rating the feed aims at. Automatic follows the player's own rating
 * by an offset; custom is a fixed rating.
 */
export function PuzzleFeedTargetView(props: FeedProps): JSX.Element {
  return (
    <StackVertical gap="sm">
      <TargetMode {...props} />
      <TargetStepper {...props} />
    </StackVertical>
  );
}
