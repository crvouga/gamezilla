import { initialSpaceDeviceToken } from '@libs/spaces-device-shared-ts/space-device-state';
import {
  isSpaceDevicePassiveCommand,
  SpaceDeviceCommand,
  SpaceDeviceControlAttr,
  UseSpaceDevice,
} from '@libs/spaces-shared-ts/space-device-control';
import type { RoomStatus } from '@pkgs/room-root-client-ts/room-client';
import type {
  RoomCommandPayload,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';

export function prepareSpaceDeviceCommand(
  state: RoomState,
  payload: RoomCommandPayload,
  {
    memberId,
    clientId,
    status,
  }: { memberId: string; clientId: string; status: RoomStatus }
): RoomCommandPayload | null {
  if (UseSpaceDevice.is(payload)) {
    return status.isConnected && status.isSynced ? payload : null;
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
