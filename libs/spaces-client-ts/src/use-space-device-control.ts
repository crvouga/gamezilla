import { useMyId } from '@libs/auth-client-ts/use-current-user';
import {
  SpaceDeviceControlAttr,
  UseSpaceDevice,
} from '@libs/spaces-shared-ts/space-device-control';
import { useNamedRoomRoster } from '@pkgs/room-root-client-ts/room-clients-context';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { createMemo } from 'solid-js';
import { useSpaceOpenRoomEntry } from './space-open-rooms-store';
import {
  useSpaceRoomClientId,
  useSpaceRoomSessionId,
} from './space-room-context';
import { useSpaceDeviceTakeover } from './use-space-device-takeover';
import {
  SPACE_ROOM_NAME,
  useSpaceRoomSelector,
} from './use-space-room-selector';

export function useSpaceDeviceControl() {
  const memberId = useMyId();
  const clientId = useSpaceRoomClientId();
  const controls = useSpaceRoomSelector(SpaceDeviceControlAttr.controls.from);
  const connected = useSpaceRoomSelector(RoomMetaAttr.isConnected.from);
  const synced = useSpaceRoomSelector(RoomMetaAttr.isSynced.from);
  const roster = useNamedRoomRoster(SPACE_ROOM_NAME);
  const spaceId = useSpaceRoomSessionId();
  const entry = useSpaceOpenRoomEntry(() => spaceId() ?? '');
  const takeover = useSpaceDeviceTakeover(() => entry()?.room ?? null);
  const control = createMemo(() => controls()[memberId()]);
  const following = createMemo(
    () => control() !== undefined && control()?.clientId !== clientId()
  );
  const online = () => connected() && synced();
  const devices = createMemo(() =>
    online()
      ? new Set(
          roster()
            .filter((actor) => actor.id === memberId())
            .map((actor) => actor.clientId.replace(/^away:/, ''))
        ).size
      : 0
  );
  return {
    control,
    pending: takeover.pending,
    failed: takeover.failed,
    following,
    online,
    devices,
    takeControl: () => {
      const id = clientId();
      if (id === null || !online()) return;
      takeover.take(
        UseSpaceDevice({
          clientId: id,
          expectedToken: control()?.token ?? null,
        })
      );
    },
  };
}
