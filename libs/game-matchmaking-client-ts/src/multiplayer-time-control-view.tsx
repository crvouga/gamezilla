import {
  type ClockSpeed,
  MULTIPLAYER_SPEEDS,
  TIME_CONTROLS,
  timeControlKey,
} from '@libs/game-matchmaking-shared-ts/time-control';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Grid } from '@pkgs/ui-root-client-ts/grid';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import {
  MultiplayerMenuPlace,
  type MultiplayerPlaceFrame,
} from './multiplayer-place-frame';
import {
  MultiplayerRatingFigure,
  type MultiplayerRatingView,
} from './multiplayer-ratings';
import { SpeedIcon, SpeedName } from './speed-name';
import { timeControlChoiceText, timeControlWords } from './time-control-name';

function SpeedSectionTitle(props: {
  readonly speed: ClockSpeed;
  readonly rating?: MultiplayerRatingView | undefined;
}): JSX.Element {
  return (
    <StackHorizontal align="center" gap="xs">
      <SpeedIcon speed={props.speed} />
      <SpeedName speed={props.speed} />
      <Show when={props.rating}>
        {(rating) => (
          <>
            {' · '}
            <Text variant="inherit" numeral tone="secondary">
              <MultiplayerRatingFigure rating={rating()} />
            </Text>
          </>
        )}
      </Show>
    </StackHorizontal>
  );
}

function SpeedSection(props: {
  readonly speed: ClockSpeed;
  readonly timeControl: string;
  readonly rating?: MultiplayerRatingView | undefined;
  readonly onChoose: (timeControl: string) => void;
}): JSX.Element {
  return (
    <MenuSection
      title={<SpeedSectionTitle speed={props.speed} rating={props.rating} />}
      footer={
        props.speed === 'daily' ? <Trans>Max time per move</Trans> : undefined
      }
    >
      <Grid columns={3} gap="sm">
        <For each={TIME_CONTROLS.filter((c) => c.speed === props.speed)}>
          {(control) => (
            <Button
              title={timeControlChoiceText(control.id)}
              aria-label={timeControlWords(control.id)}
              aria-pressed={props.timeControl === control.id}
              variant={props.timeControl === control.id ? 'solid' : 'outline'}
              intent={props.timeControl === control.id ? 'primary' : 'neutral'}
              onClick={() => props.onChoose(control.id)}
              dataSet={{
                testid: `multiplayer-time-control-${timeControlKey(control.id)}`,
              }}
            />
          )}
        </For>
      </Grid>
    </MenuSection>
  );
}

/**
 * The clock a search is for: every offered time control, grouped by its
 * speed with the person's pool rating, the chosen one marked. Pressing one
 * chooses it and returns to finding an opponent; Back keeps the choice as
 * it was.
 */
export function MultiplayerTimeControlView(
  props: MultiplayerPlaceFrame & {
    /** The time control chosen now. */
    readonly timeControl: string;
    /** The person's ratings across speeds, shown quietly beside each speed. */
    readonly ratings?: readonly MultiplayerRatingView[] | undefined;
    /** Chooses a time control and returns to finding an opponent. */
    readonly onChoose: (timeControl: string) => void;
  }
): JSX.Element {
  const ratingFor = (speed: ClockSpeed): MultiplayerRatingView | undefined =>
    props.ratings?.find((candidate) => candidate.pool === speed);
  return (
    <MultiplayerMenuPlace
      {...props}
      title={<Trans>Time control</Trans>}
      subtitle={
        <Trans>
          Each player's time for the whole game, plus seconds added every move.
          Chosen now: {timeControlWords(props.timeControl)}.
        </Trans>
      }
    >
      <For each={MULTIPLAYER_SPEEDS}>
        {(speed) => (
          <SpeedSection
            speed={speed}
            timeControl={props.timeControl}
            rating={ratingFor(speed)}
            onChoose={props.onChoose}
          />
        )}
      </For>
    </MultiplayerMenuPlace>
  );
}
