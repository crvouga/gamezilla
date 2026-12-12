import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { RoomEffectHandler } from './handler';
import type { RoomStorage } from './server-core-storage';
import type {
  RoomActor,
  RoomCommand,
  RoomCommandPayload,
  RoomEffect,
  RoomError,
  RoomEvent,
  RoomModule,
  RoomState,
} from './types';
import type { ClientToServerWire } from './wire';
import { ROOM_WIRE_KIND, WIRE_VERSION } from './wire';

export type RoomServerConfig<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
> = {
  readRoom?: ((topic: string) => Promise<RoomState>) | undefined;
  topic: string;
  module: RoomModule<S, C, E, Identity>;
  storage: RoomStorage;
  authorize?: (
    identity: Identity,
    topic: string,
    command: RoomCommand<C>,
    grants: readonly string[]
  ) => Promise<{ ok: true } | { ok: false; reason: string }>;
  clock: Clock;
  timers?: Timers;
  onError?: (error: unknown) => void;
  effectHandlers?: readonly RoomEffectHandler[];
};

type Sender = (payload: unknown) => void;

export type RoomConnection = {
  readonly id: string;
  readonly send: Sender;
  readonly actor: RoomActor;
  readonly view: import('./types').RoomConnectionView;
  readonly grants: readonly string[];
};

export type RoomPeer = {
  receive(raw: unknown): Promise<void>;
  close(): void;
};

export type RoomAttachment<Identity = string> = {
  readonly id: string;
  readonly actor: RoomActor & { readonly id: Identity };
  readonly send: RoomConnection['send'];
  readonly silent?: boolean;
  readonly grants?: readonly string[];
};

export const NO_GRANTS: readonly string[] = Object.freeze([]);

export type CommandFrame = Extract<
  ClientToServerWire,
  { kind: typeof ROOM_WIRE_KIND.command }
>;

export type CommitArgs<E extends RoomEvent> = {
  readonly actor: RoomActor;
  readonly commandId: string;
  readonly events: E[];
  readonly effects: readonly RoomEffect[];
};

export const PONG_FRAME = Object.freeze({
  v: WIRE_VERSION,
  kind: ROOM_WIRE_KIND.pong,
});

export function rejectedFrame(commandId: string, error: RoomError): unknown {
  return { v: WIRE_VERSION, kind: ROOM_WIRE_KIND.rejected, commandId, error };
}
