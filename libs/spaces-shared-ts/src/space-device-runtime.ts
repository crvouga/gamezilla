import type { Message } from '@pkgs/message-shared-ts/message';
import type { RoomRuntime } from '@pkgs/room-root-shared-ts/runtime';
import {
  ROOM_ERROR_TYPE,
  type RoomModule,
  type RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { PreviewPuzzlePath } from './puzzle-path-preview';
import { unwrapSpaceDeviceCommand } from './space-device-control';

type Factory = NonNullable<
  RoomModule<RoomState, Message, Message, string>['createRuntime']
>;

export function deviceControlledRuntime(create: Factory): Factory {
  return (ports) => {
    const runtime = create(ports);
    let state: RoomState = {};
    const guarded: RoomRuntime<RoomState, Message, string> = {
      ...(runtime.recover === undefined
        ? {}
        : {
            recover: (current: RoomState, payload: Message) =>
              runtime.recover?.(current, payload) ?? null,
          }),
      ...(runtime.project === undefined
        ? {}
        : {
            project: (current: RoomState) =>
              runtime.project?.(current) ?? current,
          }),
      update(current) {
        state = current;
        runtime.update?.(current);
      },
      presence: (actors) => runtime.presence?.(actors),
      dispose: () => runtime.dispose?.(),
      receive(command, identity, actor) {
        const checked = unwrapSpaceDeviceCommand(state, command, identity, {
          actor,
        });
        if (checked.error !== null) return checked.error;
        if (PreviewPuzzlePath.is(checked.command.payload)) {
          ports.publish(checked.command.payload, [identity]);
          return null;
        }
        if (runtime.receive !== undefined)
          return runtime.receive(checked.command, identity, actor);
        return {
          type: ROOM_ERROR_TYPE.invalidCommand,
          reason: 'this room does not accept signals',
        };
      },
    };
    return guarded;
  };
}
