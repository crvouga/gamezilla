import type { LiveRoomRuntime } from './runtime';
import type { RoomCommandPayload, RoomState } from './types';

export type RoomSignalHandler<Identity> = NonNullable<
  LiveRoomRuntime<RoomState, RoomCommandPayload, Identity>['receiveSignal']
>;

export type RoomSignalListener = (payload: RoomCommandPayload) => void;
