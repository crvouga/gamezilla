import type { connectRoomSimulation } from '@libs/game-session-client-ts/room-simulation-session';
import {
  isSpaceDevicePassiveCommand,
  SpaceDeviceCommand,
  SpaceDeviceControlAttr,
} from '@libs/spaces-shared-ts/space-device-control';
import { present } from '@pkgs/assert-root-shared-ts/present';

type Room = Parameters<typeof connectRoomSimulation>[0]['room'];

export function simulationDeviceCommand(
  state: ReturnType<Room['state']['read']>,
  identity: string,
  clientId: string,
  command: Parameters<Room['live']['send']>[0]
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
  const prepare = (command: Parameters<Room['live']['send']>[0]) =>
    simulationDeviceCommand(room.state.read(), identity, identity, command);
  return {
    state: room.state,
    status: room.status,
    persistence: room.persistence,
    live: { ...room.live, send: (command) => room.live.send(prepare(command)) },
    command: (command) => room.command(prepare(command)),
  };
}

export function simulationDevicePayload(
  command: Parameters<Room['live']['send']>[0]
) {
  return SpaceDeviceCommand.is(command) ? command.payload.command : command;
}
