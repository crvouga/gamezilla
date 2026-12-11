import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { isViewingSpaceClient } from '@libs/spaces-device-shared-ts/space-presence-client-id';
import {
  SpaceDeviceControlAttr,
  UseSpaceDevice,
} from '@libs/spaces-shared-ts/space-device-control';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import { useNamedRoomRoster } from '@pkgs/room-root-client-ts/room-clients-context';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import type { RoomActor } from '@pkgs/room-root-shared-ts/types';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { createMemo } from 'solid-js';
import { useSpaceOpenRoomEntry } from './space-open-rooms-store';
import {
  useSpaceRoomClientId,
  useSpaceRoomSessionId,
} from './space-room-context';
import { useSpaceDeviceTakeover } from './use-space-device-takeover';
import { useSpacePeople } from './use-space-people';
import {
  SPACE_ROOM_NAME,
  useSpaceRoomSelector,
} from './use-space-room-selector';

export function disconnectedGuests(
  roster: readonly RoomActor[],
  seats: readonly string[],
  hostId: string | null,
  viewerId: string
): string[] {
  const present = new Set(roster.map((actor) => actor.id));
  if (!hostId || !present.has(hostId)) return [];
  return seats.filter(
    (id) => id !== viewerId && id !== hostId && !present.has(id)
  );
}

function useGuestConnections(online: () => boolean) {
  const memberId = useMyId();
  const roster = useNamedRoomRoster(SPACE_ROOM_NAME);
  const seats = useSpaceRoomSelector(SpaceMembersRoomAttr.seats.from);
  const host = useSpaceRoomSelector(SpaceMembersRoomAttr.hostMemberId.from);
  const controls = useSpaceRoomSelector(SpaceDeviceControlAttr.controls.from);
  const hostWaiting = () => {
    const hostId = host();
    if (!online() || !hostId || hostId === memberId()) return false;
    const owner = controls()[hostId];
    const hosts = roster().filter((actor) => actor.id === hostId);
    return (
      owner !== undefined &&
      hosts.length > 0 &&
      !hosts.some((actor) => actor.clientId === owner.clientId)
    );
  };
  const guests = useSpacePeople(() =>
    online()
      ? disconnectedGuests(roster(), Object.keys(seats()), host(), memberId())
      : []
  );
  return {
    hostWaiting,
    offlineGuests: () =>
      guests()
        .map((person) => person.name)
        .join(', '),
  };
}

export function useSpaceDeviceControl() {
  const memberId = useMyId();
  const clientId = useSpaceRoomClientId();
  const controls = useSpaceRoomSelector(SpaceDeviceControlAttr.controls.from);
  const connected = useSpaceRoomSelector(RoomMetaAttr.isConnected.from);
  const synced = useSpaceRoomSelector(RoomMetaAttr.isSynced.from);
  const roster = useNamedRoomRoster(SPACE_ROOM_NAME);
  const spaceId = useSpaceRoomSessionId();
  const entry = useSpaceOpenRoomEntry(() => spaceId() ?? '');
  const engine = useSyncEngine();
  const hasRoster = useSpaceRoomSelector(RoomMetaAttr.hasRoster.from);
  const network = () => engine.status().online;
  const online = () => network() && connected() && synced() && hasRoster();
  const takeover = useSpaceDeviceTakeover(() =>
    online() ? (entry()?.room ?? null) : null
  );
  const control = createMemo(() => controls()[memberId()]);
  const following = createMemo(
    () => control() !== undefined && control()?.clientId !== clientId()
  );
  const devices = createMemo(
    () =>
      new Set(
        roster()
          .filter(
            (actor) =>
              actor.id === memberId() && isViewingSpaceClient(actor.clientId)
          )
          .map((actor) => actor.clientId)
      )
  );
  return {
    control,
    pending: takeover.pending,
    failed: takeover.failed,
    following,
    online,
    network,
    ...useGuestConnections(online),
    devices: () => (online() ? devices().size : 0),
    controllerAbsent: () =>
      online() && following() && !devices().has(control()?.clientId ?? ''),
    takeControl: () => {
      const id = clientId();
      if (id === null || !online() || !following() || !devices().has(id))
        return;
      takeover.take(
        UseSpaceDevice({
          clientId: id,
          expectedToken: control()?.token ?? null,
        })
      );
    },
  };
}
