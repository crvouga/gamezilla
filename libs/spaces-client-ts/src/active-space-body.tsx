import { isViewingSpaceClient } from '@libs/spaces-device-shared-ts/space-presence-client-id';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, Show } from 'solid-js';

import { GamesMainMenu } from './games-main-menu';
import { useSpaceAdmissionsInFlight } from './space-admissions-in-flight';
import {
  type SpaceOpenRoomEntry,
  useSpaceOpenRoomEntry,
} from './space-open-rooms-store';
import { SpaceScreenChromeProvider } from './space-screen-chrome';
import { SpaceScreenFrame } from './space-screen-frame';
import type { SpaceSessionUiValue } from './space-session-ui-context';
import { SpaceSessionUiProvider } from './space-session-ui-context';
import { spaceStageLoading } from './space-stage-loading';
import { useAnnounceJoinedOnSync } from './use-announce-joined-on-sync';
import { useNoteSpaceActivity } from './use-note-space-activity';
import { type StoredBrowse, useStoredBrowse } from './use-offline-game-browse';
import { SpaceQuietHost } from './use-space-device-quiet';
import { useSpaceHostConnection } from './use-space-host-connection';
import { useSpaceRoomSelector } from './use-space-room-selector';

export type ActiveSpaceBodyProps = {
  spaceId: string;
  live: boolean;
  onRequestStop: () => void;
  onRequestLeave: () => void;
  onPressHome: () => void;
};

function spaceSessionUi(props: ActiveSpaceBodyProps): SpaceSessionUiValue {
  return {
    get spaceId() {
      return props.spaceId;
    },
    get onRequestStop() {
      return () => props.onRequestStop();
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

function useStartedHere(
  spaceId: () => string,
  entry: () => SpaceOpenRoomEntry | null
): () => boolean {
  const admissions = useSpaceAdmissionsInFlight();
  return () => {
    if (admissions?.startedHere(spaceId()) !== true) return false;
    const room = entry()?.room;
    return room === undefined || room.getLastSeq() === 0;
  };
}

function useSpaceStageStatus(
  props: ActiveSpaceBodyProps,
  browse: StoredBrowse
): () => 'loading' | 'ready' {
  const engine = useSyncEngine();
  const entry = useSpaceOpenRoomEntry(() => props.spaceId);
  const hasSyncedState = useSpaceRoomSelector(RoomMetaAttr.hasSyncedState.from);
  const isSynced = useSpaceRoomSelector(RoomMetaAttr.isSynced.from);
  const startedHere = useStartedHere(() => props.spaceId, entry);
  const [shownRoom, setShownRoom] = createSignal<
    SpaceOpenRoomEntry['room'] | null
  >(null);
  const status = (): 'loading' | 'ready' => {
    const current = entry();
    const loading = spaceStageLoading({
      live: props.live,
      roomHydrated: current !== null && current.admitted,
      roomCurrent:
        current !== null &&
        (isViewingSpaceClient(current.clientId) ||
          isSynced() ||
          shownRoom() === current.room),
      online: engine.status().online,
      hasSyncedState: hasSyncedState(),
      startedHere: startedHere(),
      browseReady: browse.ready(),
    });
    return loading ? 'loading' : 'ready';
  };
  createEffect(
    () => (status() === 'ready' ? (entry()?.room ?? null) : null),
    (room) => {
      if (room !== null) setShownRoom(() => room);
    }
  );
  return status;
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
  const browse = useStoredBrowse();
  const sessionUi = spaceSessionUi(props);
  const status = useSpaceStageStatus(props, browse);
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
          checkingHost={connection() === 'loading'}
        >
          <SpaceScreenFrame>
            <GamesMainMenu browse={browse} />
          </SpaceScreenFrame>
        </SpaceScreenChromeProvider>
      </SpaceQuietHost>
    </SpaceSessionUiProvider>
  );
}
