import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { ClientRoomStorage } from '@pkgs/room-root-shared-ts/core-storage';
import type { RoomEffectHandler } from '@pkgs/room-root-shared-ts/handler';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import type {
  RoomCommandPayload,
  RoomError,
  RoomEvent,
  RoomModule,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { RoomStatus } from './room-readable';

export type RoomClientConfig<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
> = {
  topic: string;
  module: RoomModule<S, C, E, Identity>;
  storage: ClientRoomStorage;
  transport: ClientTransport;
  identity: Identity;
  onClose?: () => void;
  onError?: (err: RoomError | Error) => void;
  clock: Clock;
  timers: Timers;
  createId: CreateId;
  effectHandlers?: readonly RoomEffectHandler[];
  prepareCommand?: (state: S, payload: C, status: RoomStatus) => C | null;
  prepareSignal?: (
    state: S,
    payload: RoomCommandPayload,
    status: RoomStatus
  ) => RoomCommandPayload | null;
};
