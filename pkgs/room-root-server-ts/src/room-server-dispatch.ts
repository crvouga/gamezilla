import type {
  HandleResult,
  RoomActor,
  RoomCommand,
  RoomCommandPayload,
  RoomConnectionView,
  RoomEffect,
  RoomError,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';

export type RoomDispatch<S extends RoomState, Identity> = {
  connectionView?(grants: readonly string[]): RoomConnectionView;
  initialState(): S;
  handle(
    state: S,
    command: RoomCommand,
    identity: Identity | string
  ): HandleResult;
  reduce(state: S, event: RoomEvent): S;
  audience?(event: RoomEvent): readonly string[] | null;
  presenceCommand?(
    state: S,
    present: readonly string[],
    roster?: readonly RoomActor[],
    authorities?: readonly string[]
  ): RoomCommandPayload | null;
  presentActor?(actor: RoomActor): boolean;
  availabilityChange?(
    state: S,
    available: boolean,
    now: number
  ): {
    events: RoomEvent[];
    effects?: readonly RoomEffect[];
  } | null;
};

export type RoomAuthorizer<Identity> = {
  check(
    identity: Identity | string,
    topic: string,
    command: RoomCommand,
    grants: readonly string[]
  ): Promise<{ ok: true } | { ok: false; reason: string }>;
};

export type CommandAuthorizer<Identity> = (
  identity: Identity | string,
  command: RoomCommand,
  grants: readonly string[]
) => Promise<RoomError | null>;

export function commandAuthorizer<Identity>(
  topic: string,
  check: RoomAuthorizer<Identity>['check'] | undefined
): CommandAuthorizer<Identity> {
  if (check === undefined) return async () => null;
  return async (identity, command, grants) => {
    const a = await check(identity, topic, command, grants);
    if (a.ok) return null;
    return { type: ROOM_ERROR_TYPE.unauthorized, reason: a.reason };
  };
}
