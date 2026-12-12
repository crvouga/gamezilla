import type { Message } from '@pkgs/message-shared-ts/message';
import type { LiveRoomRuntime } from '@pkgs/room-root-shared-ts/runtime';
import {
  ROOM_ERROR_TYPE,
  type RoomModule,
  type RoomState,
} from '@pkgs/room-root-shared-ts/types';
import {
  PreviewPuzzlePath,
  unwrapSpaceDeviceCommand,
} from './space-device-control';

type Factory = NonNullable<
  RoomModule<RoomState, Message, Message, string>['live']
>['start'];

export function deviceControlledRuntime(create?: Factory): Factory {
  return (ports) => {
    const runtime = create?.(ports);
    let state: RoomState = {};
    const guarded: LiveRoomRuntime<RoomState, Message, string> = {
      ...(runtime?.recoverCommand === undefined
        ? {}
        : {
            recoverCommand: (current: RoomState, payload: Message) =>
              runtime?.recoverCommand?.(current, payload) ?? null,
          }),
      ...(runtime?.projectState === undefined
        ? {}
        : {
            projectState: (current: RoomState) =>
              runtime?.projectState?.(current) ?? current,
          }),
      stateChanged(current) {
        state = current;
        runtime?.stateChanged(current);
      },
      presenceChanged: (actors) => runtime?.presenceChanged?.(actors),
      dispose: () => runtime?.dispose(),
      receiveSignal(command, identity, actor) {
        const checked = unwrapSpaceDeviceCommand(state, command, identity, {
          actor,
        });
        if (checked.error !== null) return checked.error;
        if (PreviewPuzzlePath.is(checked.command.payload)) {
          ports.broadcast(checked.command.payload, [identity]);
          return null;
        }
        if (runtime !== undefined)
          return runtime.receiveSignal(checked.command, identity, actor);
        return {
          type: ROOM_ERROR_TYPE.invalidCommand,
          reason: 'this room does not accept signals',
        };
      },
    };
    return guarded;
  };
}
