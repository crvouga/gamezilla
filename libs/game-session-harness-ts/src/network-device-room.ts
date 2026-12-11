import type { connectRoomSimulation } from '@libs/game-session-client-ts/room-simulation-session';
import { SubmitSimulationInput } from '@libs/game-simulation-shared-ts/simulation-messages';
import {
  isSpaceDevicePassiveCommand,
  SpaceDeviceCommand,
  SpaceDeviceControlAttr,
} from '@libs/spaces-shared-ts/space-device-control';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { RoomCommandPayload } from '@pkgs/room-root-shared-ts/types';

type Room = Parameters<typeof connectRoomSimulation>[0]['room'];

export function networkDeviceRoom(room: Room, identity: string): Room {
  return {
    getSnapshot: room.getSnapshot.bind(room),
    subscribe: room.subscribe.bind(room),
    subscribeSignal: room.subscribeSignal.bind(room),
    dispatch: room.dispatch.bind(room),
    flushIo: room.flushIo.bind(room),
    loadLiveCheckpoint: room.loadLiveCheckpoint.bind(room),
    saveLiveCheckpoint: room.saveLiveCheckpoint.bind(room),
    sendSignal: (command) =>
      room.sendSignal(
        isSpaceDevicePassiveCommand(command)
          ? command
          : SpaceDeviceCommand({
              clientId: identity,
              token: present(
                SpaceDeviceControlAttr.controls.from(room.getSnapshot())[
                  identity
                ],
                'connected device control'
              ).token,
              command,
            })
      ),
  };
}

export function simulationInputOf(payload: RoomCommandPayload) {
  const command = SpaceDeviceCommand.is(payload)
    ? payload.payload.command
    : payload;
  return SubmitSimulationInput.is(command) ? command.payload : null;
}
