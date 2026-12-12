import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { GaugeIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import {
  MultiplayerRatingFigure,
  MultiplayerRatingGames,
  MultiplayerRatingPoolName,
  type MultiplayerRatingView,
} from './multiplayer-ratings';
import { SpeedIcon } from './speed-name';

function RatingIcon(props: {
  readonly pool: MultiplayerRatingView['pool'];
}): JSX.Element {
  return (
    <Show when={props.pool !== 'game'} fallback={<GaugeIcon size="md" />}>
      <SpeedIcon speed={props.pool} tiled />
    </Show>
  );
}

/**
 * The person's own multiplayer rating in every pool the game rates, inline
 * on the setup: one row per speed, or the game's one rating, each the
 * number over how many rated games stand behind it.
 */
export function MultiplayerRatingsView(props: {
  readonly ratings: readonly MultiplayerRatingView[];
}): JSX.Element {
  return (
    <MenuSection
      title={<Trans>Your ratings</Trans>}
      footer={
        <Trans>
          Every matched game is rated. A rating moves once when its game ends.
        </Trans>
      }
    >
      <For each={props.ratings}>
        {(rating) => (
          <MenuRow
            leading={<RatingIcon pool={rating.pool} />}
            iconTone="brand"
            title={<MultiplayerRatingPoolName pool={rating.pool} />}
            caption={<MultiplayerRatingGames rating={rating} />}
            value={
              <Text
                variant="stat"
                numeral
                testId={`multiplayer-rating-${rating.pool}-value`}
              >
                <MultiplayerRatingFigure rating={rating} />
              </Text>
            }
            dataSet={{ testid: `multiplayer-rating-${rating.pool}` }}
          />
        )}
      </For>
    </MenuSection>
  );
}
