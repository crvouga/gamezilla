import type { MultiplayerRatingPool } from '@libs/game-matchmaking-shared-ts/time-control';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import {
  ActivityIcon,
  ClockIcon,
  FlameIcon,
  GaugeIcon,
  SunIcon,
} from '@pkgs/ui-root-client-ts/icons';
import type { JSX } from '@solidjs/web';
import { Match, Switch } from 'solid-js';

export function SpeedName(props: { readonly speed: string }): JSX.Element {
  return (
    <Switch>
      <Match when={props.speed === ('bullet' satisfies MultiplayerRatingPool)}>
        <Trans>Bullet</Trans>
      </Match>
      <Match when={props.speed === ('blitz' satisfies MultiplayerRatingPool)}>
        <Trans>Blitz</Trans>
      </Match>
      <Match when={props.speed === ('rapid' satisfies MultiplayerRatingPool)}>
        <Trans>Rapid</Trans>
      </Match>
      <Match
        when={props.speed === ('classical' satisfies MultiplayerRatingPool)}
      >
        <Trans>Classical</Trans>
      </Match>
      <Match when={props.speed === ('daily' satisfies MultiplayerRatingPool)}>
        <Trans>Daily</Trans>
      </Match>
    </Switch>
  );
}

export function SpeedIcon(props: { readonly speed: string }): JSX.Element {
  return (
    <Switch>
      <Match when={props.speed === ('bullet' satisfies MultiplayerRatingPool)}>
        <FlameIcon size="sm" tone="secondary" />
      </Match>
      <Match when={props.speed === ('blitz' satisfies MultiplayerRatingPool)}>
        <ActivityIcon size="sm" tone="secondary" />
      </Match>
      <Match when={props.speed === ('rapid' satisfies MultiplayerRatingPool)}>
        <GaugeIcon size="sm" tone="secondary" />
      </Match>
      <Match
        when={props.speed === ('classical' satisfies MultiplayerRatingPool)}
      >
        <ClockIcon size="sm" tone="secondary" />
      </Match>
      <Match when={props.speed === ('daily' satisfies MultiplayerRatingPool)}>
        <SunIcon size="sm" tone="secondary" />
      </Match>
    </Switch>
  );
}
