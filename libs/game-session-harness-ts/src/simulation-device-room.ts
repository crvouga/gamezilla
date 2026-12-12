import type { connectRoomSimulation } from '@libs/game-session-client-ts/room-simulation-session';
import {
  isSpaceDevicePassiveCommand,
  SpaceDeviceCommand,
  SpaceDeviceControlAttr,
} from '@libs/spaces-shared-ts/space-device-control';
import { present } from '@pkgs/assert-root-shared-ts/present';

type Room = Parameters<typeof connectRoomSimulation>[0]['room'];

export function simulationDeviceCommand(
  state: ReturnType<Room['getSnapshot']>,
  identity: string,
  clientId: string,
  command: Parameters<Room['sendSignal']>[0]
) {
  return isSpaceDevicePassiveCommand(command)
    ? command
    : SpaceDeviceCommand({
        clientId,
        token: present(
          SpaceDeviceControlAttr.controls.from(state)[identity],
          'connected device control'
        ).token,
        command,
      });
}

export function simulationDeviceRoom(room: Room, identity: string): Room {
  const prepare = (command: Parameters<Room['sendSignal']>[0]) =>
    simulationDeviceCommand(room.getSnapshot(), identity, identity, command);
  return {
    getSnapshot: room.getSnapshot.bind(room),
    subscribe: room.subscribe.bind(room),
    subscribeSignal: room.subscribeSignal.bind(room),
    dispatch: (command) => room.dispatch(prepare(command)),
    flushIo: room.flushIo.bind(room),
    loadLiveCheckpoint: room.loadLiveCheckpoint.bind(room),
    saveLiveCheckpoint: room.saveLiveCheckpoint.bind(room),
    sendSignal: (command) => room.sendSignal(prepare(command)),
  };
}

export function simulationDevicePayload(
  command: Parameters<Room['sendSignal']>[0]
) {
  return SpaceDeviceCommand.is(command) ? command.payload.command : command;
}
