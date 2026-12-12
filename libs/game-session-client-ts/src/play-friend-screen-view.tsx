import type { JSX } from '@solidjs/web';
import type { GameSessionScreenViewProps } from './game-session-screen-view';
import { PlayFriendSetupPlace } from './play-friend-setup-view';
import { PlayFriendStagePlace } from './play-friend-stage-view';
import { PlaySetupEntry } from './play-setup-entry';
import { SessionScreenView } from './session-screen-view';

/** Choose a game to play with another person, then play the resulting session. */
export function PlayFriendScreenView(
  props: GameSessionScreenViewProps
): JSX.Element {
  return (
    <SessionScreenView
      {...props}
      mode="vs-human"
      Entry={PlaySetupEntry}
      Setup={PlayFriendSetupPlace}
      Stage={PlayFriendStagePlace}
    />
  );
}
