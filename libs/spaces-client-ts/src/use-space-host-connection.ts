import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { useNamedRoomRoster } from '@pkgs/room-root-client-ts/room-clients-context';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { type Accessor, createMemo } from 'solid-js';
import { useSpaceRoomSessionId } from './space-room-context';
import { useConfirmedHostAbsence } from './use-confirmed-host-absence';
import { SpaceField, useSpaceColumn } from './use-space-column';
import {
  SPACE_ROOM_NAME,
  useSpaceRoomSelector,
} from './use-space-room-selector';

type HostLink = 'ready' | 'loading' | 'offline' | 'host-offline';

function guestLinkWhileDark(args: {
  online: boolean;
  inRoom: boolean;
  hostWasGone: boolean;
  dropConfirmed: boolean;
}): HostLink | null {
  if (!args.online) return args.hostWasGone ? 'host-offline' : 'offline';
  if (args.inRoom) return null;
  return args.dropConfirmed || args.hostWasGone ? 'host-offline' : 'loading';
}

export function useSpaceHostConnection(): Accessor<HostLink> {
  const myId = useMyId();
  const spaceId = useSpaceRoomSessionId();
  const host = useSpaceColumn(() => spaceId() ?? '', SpaceField.hostMemberId);
  const roster = useNamedRoomRoster(SPACE_ROOM_NAME);
  const connected = useSpaceRoomSelector(RoomMetaAttr.isConnected.from);
  const synced = useSpaceRoomSelector(RoomMetaAttr.isSynced.from);
  const hasRoster = useSpaceRoomSelector(RoomMetaAttr.hasRoster.from);
  const engine = useSyncEngine();
  const inRoom = createMemo(() => connected() && hasRoster());
  const absent = createMemo(
    () =>
      !host.isLoading() &&
      inRoom() &&
      !roster().some((actor) => actor.id === host.value())
  );
  const confirmedAbsent = useConfirmedHostAbsence(absent);
  const sawHost = createMemo<boolean>(
    (seen) => seen === true || (inRoom() && !absent())
  );
  const dropConfirmed = useConfirmedHostAbsence(
    () => sawHost() && engine.status().online && !inRoom()
  );
  let hostOfflineKnown = false;
  return createMemo(() => {
    const hostId = host.value();
    if (host.isLoading() || hostId === null) return 'loading';
    if (hostId === myId()) return 'ready';
    const dark = guestLinkWhileDark({
      online: engine.status().online,
      inRoom: inRoom(),
      hostWasGone: hostOfflineKnown,
      dropConfirmed: dropConfirmed(),
    });
    if (dark !== null) return dark;
    hostOfflineKnown = absent();
    if (hostOfflineKnown && !confirmedAbsent()) return 'loading';
    if (hostOfflineKnown) return 'host-offline';
    return synced() ? 'ready' : 'loading';
  });
}
