import type { RoomRuntime } from './runtime';
import type { RoomCommandPayload, RoomState } from './types';

export type RoomSignalHandler<Identity> = NonNullable<
  RoomRuntime<RoomState, RoomCommandPayload, Identity>['receive']
>;

export type RoomSignalListener = (payload: RoomCommandPayload) => void;
