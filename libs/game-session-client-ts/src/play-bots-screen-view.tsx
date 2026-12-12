import type { JSX } from '@solidjs/web';
import type { GameSessionScreenViewProps } from './game-session-screen-view';
import { PlayBotsEntryPlace } from './play-bots-entry-view';
import { PlayBotsSetupPlace } from './play-bots-setup-view';
import { PlayBotsStagePlace } from './play-bots-stage-view';
import { SessionScreenView } from './session-screen-view';

/** Choose a game and bot opponent, then play the resulting session. */
export function PlayBotsScreenView(
  props: GameSessionScreenViewProps
): JSX.Element {
  return (
    <SessionScreenView
      {...props}
      mode="vs-bot"
      Entry={PlayBotsEntryPlace}
      Setup={PlayBotsSetupPlace}
      Stage={PlayBotsStagePlace}
    />
  );
}
