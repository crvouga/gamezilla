import { initialSpaceDeviceToken } from '@libs/spaces-device-shared-ts/space-device-state';
import {
  isSpaceDevicePassiveCommand,
  SpaceDeviceCommand,
  SpaceDeviceControlAttr,
  UseSpaceDevice,
} from '@libs/spaces-shared-ts/space-device-control';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import type {
  RoomCommandPayload,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';

export function prepareSpaceDeviceCommand(
  state: RoomState,
  payload: RoomCommandPayload,
  memberId: string,
  clientId: string
): RoomCommandPayload | null {
  if (UseSpaceDevice.is(payload)) {
    return RoomMetaAttr.isConnected.from(state) &&
      RoomMetaAttr.isSynced.from(state)
      ? payload
      : null;
  }
  if (isSpaceDevicePassiveCommand(payload) || SpaceDeviceCommand.is(payload))
    return payload;
  const control = SpaceDeviceControlAttr.controls.from(state)[memberId];
  return SpaceDeviceCommand({
    clientId,
    token: control?.token ?? initialSpaceDeviceToken(clientId),
    command: payload,
  });
}

export function spaceDeviceCanControl(
  state: RoomState,
  memberId: string,
  clientId: string
): boolean {
  const control = SpaceDeviceControlAttr.controls.from(state)[memberId];
  return control === undefined || control.clientId === clientId;
}
