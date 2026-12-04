import type { Message } from '@pkgs/message-shared-ts/message';
import type { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import type { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import type {
  RoomCommandPayload,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';

export type ScheduledCommandSink = {
  injectCommand(args: {
    readonly id: string;
    readonly payload: Message;
    readonly identity: string;
  }): Promise<void>;
};

export type ScheduledDispatchSink = {
  dispatch(payload: Message): unknown;
};

export function scheduledCommandSink<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(server: RoomServer<S, C, E, string>): ScheduledCommandSink {
  return server;
}

export function scheduledDispatchSink<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(room: RoomClient<S, C, E, string>): ScheduledDispatchSink {
  return room;
}
