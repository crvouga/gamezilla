import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useMutationFeedback } from '@pkgs/sync-engine-client-ts/use-mutation-feedback';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, Show } from 'solid-js';

import { GamesMainMenu } from './games-main-menu';
import { useSpaceOpenRoomEntry } from './space-open-rooms-store';
import { SpaceScreenChromeProvider } from './space-screen-chrome';
import { SpaceScreenFrame } from './space-screen-frame';
import type { SpaceSessionUiValue } from './space-session-ui-context';
import { SpaceSessionUiProvider } from './space-session-ui-context';
import { spaceStageLoading } from './space-stage-loading';
import { useAnnounceJoinedOnSync } from './use-announce-joined-on-sync';
import { useNoteSpaceActivity } from './use-note-space-activity';
import { SpaceQuietHost } from './use-space-device-quiet';
import { useSpaceHostConnection } from './use-space-host-connection';
import { useSpaceRoomSelector } from './use-space-room-selector';

function useLocalRoomState(spaceId: () => string): () => boolean {
  const entry = useSpaceOpenRoomEntry(spaceId);
  const creation = useMutationFeedback('createSpace', () => ({
    spaceId: spaceId(),
  }));
  return () => {
    const current = entry();
    if (!current?.isCurrent()) return false;
    const status = creation()?.status;
    return (
      status === 'pending' ||
      status === 'confirmed' ||
      current.room.getLastSeq() > 0 ||
      current.room.getPendingQueueIds().length > 0
    );
  };
}

export type ActiveSpaceBodyProps = {
  spaceId: string;
  live: boolean;
  onRequestEnd: () => void;
  onRequestLeave: () => void;
  onPressHome: () => void;
};

function spaceSessionUi(props: ActiveSpaceBodyProps): SpaceSessionUiValue {
  return {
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
}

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
  const hasLocalRoomState = useLocalRoomState(() => props.spaceId);
  const [keptMenu, setKeptMenu] = createSignal(false);
  createEffect(
    () => connection() !== 'loading',
    (known) => {
      if (known) setKeptMenu(true);
    }
  );
  const roomSynced = useSpaceRoomSelector(RoomMetaAttr.isSynced.from);
  const [roomEverSynced, setRoomEverSynced] = createSignal(false);
  createEffect(roomSynced, (synced) => {
    if (synced) setRoomEverSynced(true);
  });
  const sessionUi = spaceSessionUi(props);

  const status = () =>
    spaceStageLoading({
      live: props.live,
      hasLocalRoomState: hasLocalRoomState(),
      online: engine.status().online,
      hostConnection: connection(),
      menuKept: keptMenu(),
      roomSynced: roomSynced(),
      roomEverSynced: roomEverSynced(),
    })
      ? 'loading'
      : 'ready';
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
