import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type {
  RoomActor,
  RoomCommand,
  RoomCommandPayload,
  RoomError,
  RoomState,
} from './types';

export type RoomRuntime<
  S extends RoomState = RoomState,
  C extends RoomCommandPayload = RoomCommandPayload,
  Identity = unknown,
> = {
  recover?(state: S, payload: RoomCommandPayload): C | null;
  project?(state: S): S;
  receive?(
    command: RoomCommand,
    identity: Identity,
    actor: RoomActor
  ): Promise<RoomError | null> | RoomError | null;
  update?(state: S): void;
  presence?(actors: readonly RoomActor[]): void;
  dispose?(): void;
};

export type RoomRuntimePorts<
  C extends RoomCommandPayload = RoomCommandPayload,
> = {
  readonly readRoom?: (topic: string) => Promise<RoomState>;
  readonly checkpoint: (payload: RoomCommandPayload) => Promise<boolean>;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly publish: (
    payload: RoomCommandPayload,
    audience?: readonly string[]
  ) => void;
  readonly commit: (id: string, payload: C) => Promise<void>;
  readonly enqueue: (work: () => void) => void;
  readonly onError: (error: unknown) => void;
};
