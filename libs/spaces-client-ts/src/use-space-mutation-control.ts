import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { SpaceDeviceControlAttr } from '@libs/spaces-device-shared-ts/space-device-state';
import {
  useSpaceRoomClientId,
  useSpaceRoomSessionId,
} from './space-room-context';
import { useSpaceRoomSelector } from './use-space-room-selector';

export function useSpaceMutationControl() {
  const memberId = useMyId();
  const clientId = useSpaceRoomClientId();
  const spaceId = useSpaceRoomSessionId();
  const controls = useSpaceRoomSelector(SpaceDeviceControlAttr.controls.from);
  return <A>(args: A): A => {
    const control = controls()[memberId()];
    if (control !== undefined && control.clientId !== clientId())
      throw new Error('Use this device before changing the game.');
    return {
      ...(spaceId() === null ? {} : { spaceId: spaceId() }),
      ...args,
      ...(control === undefined
        ? {}
        : {
            spaceControl: { clientId: control.clientId, token: control.token },
          }),
    };
  };
}
