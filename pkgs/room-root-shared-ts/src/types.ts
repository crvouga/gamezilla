import type { Keyword } from '@pkgs/keyword-shared-ts/keyword';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { RoomEffectHandler } from './handler';
import type { LiveRoomPorts, LiveRoomRuntime } from './runtime';

export type RoomState = Record<Keyword, unknown>;

export type RoomCommandPayload = Message;

export type RoomEvent = Message;

export type RoomEffect = Message;

export type RoomCommand<C extends RoomCommandPayload = RoomCommandPayload> = {
  id: string;
  ts: number;
  payload: C;
  readonly clientId?: string;
};

export type RoomActor = {
  readonly id: string;
  readonly clientId: string;
};

export type LogEntry<E extends RoomEvent = RoomEvent> = {
  seq: number;
  event: E;
  actor?: RoomActor;
  ts?: number;
};

export const ROOM_ERROR_TYPE = {
  invalidCommand: asKeyword('room.error/invalid-command'),
  unauthorized: asKeyword('room.error/unauthorized'),
  conflict: asKeyword('room.error/conflict'),
  rateLimited: asKeyword('room.error/rate-limited'),
  internal: asKeyword('room.error/internal'),
} as const;

export const ROOM_ERROR_TYPES: ReadonlySet<Keyword> = new Set<Keyword>([
  ROOM_ERROR_TYPE.invalidCommand,
  ROOM_ERROR_TYPE.unauthorized,
  ROOM_ERROR_TYPE.conflict,
  ROOM_ERROR_TYPE.rateLimited,
  ROOM_ERROR_TYPE.internal,
]);

export type RoomError =
  | { type: typeof ROOM_ERROR_TYPE.invalidCommand; reason: string }
  | { type: typeof ROOM_ERROR_TYPE.unauthorized; reason: string }
  | { type: typeof ROOM_ERROR_TYPE.conflict; reason: string; code?: string }
  | { type: typeof ROOM_ERROR_TYPE.rateLimited }
  | { type: typeof ROOM_ERROR_TYPE.internal; reason?: string };

export const SESSION_EXPIRED_REASON = 'session expired';

export function sessionExpired(): RoomError {
  return { type: ROOM_ERROR_TYPE.unauthorized, reason: SESSION_EXPIRED_REASON };
}

export function isSessionExpired(error: RoomError): boolean {
  return (
    error.type === ROOM_ERROR_TYPE.unauthorized &&
    'reason' in error &&
    error.reason === SESSION_EXPIRED_REASON
  );
}

export type HandleResult<E extends RoomEvent = RoomEvent> =
  | { ok: true; events: E[]; effects?: readonly RoomEffect[] }
  | { ok: false; error: RoomError };

export const ROOM_MODULE_NAME_REGEX = /^[a-z]+(?:-[a-z]+)*$/;

declare const roomModuleNameBrand: unique symbol;

export type RoomModuleName = string & { readonly [roomModuleNameBrand]: true };

function isRoomModuleName(text: string): text is RoomModuleName {
  return ROOM_MODULE_NAME_REGEX.test(text);
}

export function parseRoomModuleName(raw: string): RoomModuleName | null {
  const trimmed = raw.trim();
  return isRoomModuleName(trimmed) ? trimmed : null;
}

export function assertRoomModuleName(raw: string): RoomModuleName {
  const parsed = parseRoomModuleName(raw);
  if (parsed === null) {
    throw new Error(
      `invalid room module name: ${JSON.stringify(raw)} — expected lowercase kebab-case letters only (e.g. "space", "chess-lobby")`
    );
  }
  return parsed;
}

export type RoomConnectionView =
  | { readonly mode: 'full' }
  | { readonly mode: 'authority' }
  | { readonly mode: 'dependent'; readonly reason: string }
  | { readonly mode: 'dependent-read'; readonly reason: string }
  | { readonly mode: 'presence'; readonly reason: string };

export type RoomModule<
  S extends RoomState = RoomState,
  C extends RoomCommandPayload = RoomCommandPayload,
  E extends RoomEvent = RoomEvent,
  Identity = unknown,
> = {
  readonly name: RoomModuleName;
  readonly commands: {
    initialState(): S;
    handleCommand(
      state: S,
      command: RoomCommand<C>,
      identity: Identity
    ): HandleResult<E>;
    applyEvent(state: S, event: E): S;
    audience?(event: E): readonly string[] | null;
    hash(state: S): string;
  };
  readonly effects: {
    recover(state: S): readonly RoomEffect[];
    /** Authority only. Host handlers get first refusal, including built-in timers. */
    readonly handlers: readonly RoomEffectHandler[];
  };
  readonly live?: {
    start(ports: LiveRoomPorts<C>): LiveRoomRuntime<S, C, Identity>;
  };
  readonly connections: {
    view?(grants: readonly string[]): RoomConnectionView;
    presenceCommand?(
      state: S,
      present: readonly string[],
      roster?: readonly RoomActor[],
      authorities?: readonly string[]
    ): C | null;
    presentActor?(actor: RoomActor): boolean;
    availabilityChange?(
      state: S,
      available: boolean,
      now: number
    ): {
      events: E[];
      effects?: readonly RoomEffect[];
    } | null;
  };
};
