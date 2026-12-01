import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, Show } from 'solid-js';

import { GamesMainMenu } from './games-main-menu';
import { SpaceScreenChromeProvider } from './space-screen-chrome';
import { SpaceScreenFrame } from './space-screen-frame';
import type { SpaceSessionUiValue } from './space-session-ui-context';
import { SpaceSessionUiProvider } from './space-session-ui-context';
import { useAnnounceJoinedOnSync } from './use-announce-joined-on-sync';
import { useNoteSpaceActivity } from './use-note-space-activity';
import { SpaceQuietHost } from './use-space-device-quiet';
import { useSpaceHostConnection } from './use-space-host-connection';

export type ActiveSpaceBodyProps = {
  spaceId: string;
  live: boolean;
  onRequestEnd: () => void;
  onRequestLeave: () => void;
  onPressHome: () => void;
};

function ActiveSpaceEffects(props: { spaceId: string }): JSX.Element {
  useAnnounceJoinedOnSync(() => props.spaceId);
  useNoteSpaceActivity();
  return null;
}

/**
 * Body of a space session: the space's chrome and frame around the games
 * main menu. Session UI is provided via {@link SpaceSessionUiProvider}; room
 * state uses registry hooks under {@link SpaceRoomProvider}.
 *
 * The same body shows the space while it is still being found out (`live`
 * false: the frame's loading stage) and once the viewer's session is open
 * (`live` true), so the rows around the stage never unmount between the two.
 */
export function ActiveSpaceBody(props: ActiveSpaceBodyProps): JSX.Element {
  const connection = useSpaceHostConnection();
  const engine = useSyncEngine();
  const [keptMenu, setKeptMenu] = createSignal(false);
  createEffect(
    () => connection() !== 'loading',
    (known) => {
      if (known) setKeptMenu(true);
    }
  );
  const sessionUi: SpaceSessionUiValue = {
    get spaceId() {
      return props.spaceId;
    },
    get onRequestEnd() {
      return () => props.onRequestEnd();
    },
    get onRequestLeave() {
      return () => props.onRequestLeave();
    },
    get onPressHome() {
      return () => props.onPressHome();
    },
  };

  const gamesLoading = (): boolean =>
    connection() === 'loading' && engine.status().online && !keptMenu();
  const status = () => (!props.live || gamesLoading() ? 'loading' : 'ready');
  const hostOffline = (): boolean =>
    props.live && connection() === 'host-offline' && engine.status().online;

  return (
    <SpaceSessionUiProvider value={sessionUi}>
      <Show when={props.live}>
        <ActiveSpaceEffects spaceId={props.spaceId} />
      </Show>
      <SpaceQuietHost>
        <SpaceScreenChromeProvider
          status={status()}
          hostOffline={hostOffline()}
        >
          <SpaceScreenFrame>
            <GamesMainMenu />
          </SpaceScreenFrame>
        </SpaceScreenChromeProvider>
      </SpaceQuietHost>
    </SpaceSessionUiProvider>
  );
}
