import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type {
  RoomActor,
  RoomCommand,
  RoomCommandPayload,
  RoomError,
  RoomState,
} from './types';

export type LiveRoomRuntime<
  S extends RoomState = RoomState,
  C extends RoomCommandPayload = RoomCommandPayload,
  Identity = unknown,
> = {
  recoverCommand?(state: S, payload: RoomCommandPayload): C | null;
  projectState?(state: S): S;
  receiveSignal(
    signal: RoomCommand,
    identity: Identity,
    actor: RoomActor
  ): Promise<RoomError | null> | RoomError | null;
  stateChanged(state: S): void;
  presenceChanged?(actors: readonly RoomActor[]): void;
  dispose(): void;
};

export type LiveRoomPorts<C extends RoomCommandPayload = RoomCommandPayload> = {
  readonly readRoom?: (topic: string) => Promise<RoomState>;
  /** Increasing revisions allow overlapping saves at the same log sequence. */
  readonly saveLiveState: (
    payload: RoomCommandPayload,
    revision?: number
  ) => Promise<boolean>;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly broadcast: (
    payload: RoomCommandPayload,
    audience?: readonly string[]
  ) => void;
  readonly commitCommand: (id: string, payload: C) => Promise<void>;
  readonly enqueue: (work: () => void) => void;
  readonly onError: (error: unknown) => void;
};
