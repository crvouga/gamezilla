import type { JSX } from '@solidjs/web';
import { Match, Switch } from 'solid-js';
import {
  FrameClockPlace,
  FrameOptionsPlace,
  FramePrivateSetupPlace,
} from './game-frame-agreed-view';
import type { FrameSetup } from './game-frame-view-types';
import type { FramePlaceProps } from './game-session-screen-view';
import { PlayBotsSetupPlace } from './play-bots-setup-view';

type Props = FramePlaceProps;

/**
 * A bot game's setup. Each other seat is a bot, whose strength is chosen
 * on the lobby itself; the rules, the clock and a private setup open their
 * own places.
 */
export function BotSetup(
  props: Props & { readonly setup: FrameSetup }
): JSX.Element {
  const screen = () => props.place.screen;
  return (
    <Switch fallback={<PlayBotsSetupPlace {...props} />}>
      <Match when={screen() === 'options' ? props.setup.options : null}>
        {(options) => <FrameOptionsPlace {...props} options={options()} />}
      </Match>
      <Match when={screen() === 'clock' ? props.setup.options?.clock : null}>
        {(clock) => <FrameClockPlace {...props} clock={clock()} />}
      </Match>
      <Match
        when={screen() === 'private-setup' ? props.setup.privateSetup : null}
      >
        {(own) => <FramePrivateSetupPlace {...props} own={own()} />}
      </Match>
    </Switch>
  );
}
