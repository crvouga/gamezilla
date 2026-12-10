import { isNamespacedKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { isMessageEnvelope } from '@pkgs/message-shared-ts/message';
import type {
  LogEntry,
  RoomActor,
  RoomCommandPayload,
  RoomError,
} from './types';
import { ROOM_ERROR_TYPE, ROOM_ERROR_TYPES } from './types';

export const WIRE_VERSION = 1 as const;

export const MAX_WIRE_ID_LENGTH = 128;

const CLIENT_COMMAND_ID = /^[A-Za-z0-9_-]+$/;

export function isClientCommandId(id: string): boolean {
  return id.length <= MAX_WIRE_ID_LENGTH && CLIENT_COMMAND_ID.test(id);
}

export const ROOM_WIRE_KIND = {
  command: 'command',
  sync: 'sync',
  ping: 'ping',
  pong: 'pong',
  welcome: 'welcome',
  committed: 'committed',
  rejected: 'rejected',
  roster: 'roster',
  signal: 'signal',
} as const;

export type ClientToServerWire =
  | {
      v: typeof WIRE_VERSION;
      kind: typeof ROOM_WIRE_KIND.signal;
      id: string;
      ts: number;
      payload: RoomCommandPayload;
    }
  | {
      v: typeof WIRE_VERSION;
      kind: typeof ROOM_WIRE_KIND.command;
      id: string;
      ts: number;
      payload: unknown;
    }
  | {
      v: typeof WIRE_VERSION;
      kind: typeof ROOM_WIRE_KIND.sync;
      fromSeq: number;
    }
  | {
      v: typeof WIRE_VERSION;
      kind: typeof ROOM_WIRE_KIND.ping;
    };

export type ServerToClientWire =
  | {
      v: typeof WIRE_VERSION;
      kind: typeof ROOM_WIRE_KIND.signal;
      payload: RoomCommandPayload;
    }
  | {
      v: typeof WIRE_VERSION;
      kind: typeof ROOM_WIRE_KIND.welcome;
      fromSeq: number;
      lastSeq: number;
      entries: LogEntry[];
    }
  | {
      v: typeof WIRE_VERSION;
      kind: typeof ROOM_WIRE_KIND.committed;
      commandId?: string;
      entries: LogEntry[];
    }
  | {
      v: typeof WIRE_VERSION;
      kind: typeof ROOM_WIRE_KIND.rejected;
      commandId: string;
      error: RoomError;
    }
  | {
      v: typeof WIRE_VERSION;
      kind: typeof ROOM_WIRE_KIND.pong;
    }
  | {
      v: typeof WIRE_VERSION;
      kind: typeof ROOM_WIRE_KIND.roster;
      clients: readonly RoomActor[];
    };

export const PING_FRAME_TEXT = JSON.stringify({
  v: WIRE_VERSION,
  kind: ROOM_WIRE_KIND.ping,
});
export const PONG_FRAME_TEXT = JSON.stringify({
  v: WIRE_VERSION,
  kind: ROOM_WIRE_KIND.pong,
});

export function isRealtimeClientFrame(raw: unknown): boolean {
  return (
    isRecord(raw) &&
    raw['v'] === WIRE_VERSION &&
    (raw['kind'] === ROOM_WIRE_KIND.signal ||
      raw['kind'] === ROOM_WIRE_KIND.ping)
  );
}

const PING_FRAME: ClientToServerWire = Object.freeze({
  v: WIRE_VERSION,
  kind: ROOM_WIRE_KIND.ping,
});
const PONG_FRAME: ServerToClientWire = Object.freeze({
  v: WIRE_VERSION,
  kind: ROOM_WIRE_KIND.pong,
});

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isRoomErrorWire(value: unknown): value is RoomError {
  if (!isRecord(value)) return false;
  const t = value['type'];
  if (typeof t !== 'string') return false;
  if (!isNamespacedKeyword(t)) return false;
  if (!ROOM_ERROR_TYPES.has(t)) return false;
  if (value['code'] !== undefined && typeof value['code'] !== 'string')
    return false;
  if (t === ROOM_ERROR_TYPE.rateLimited) return true;
  const reason = value['reason'];
  if (reason === undefined) return t === ROOM_ERROR_TYPE.internal;
  return typeof reason === 'string';
}

function isRoomActorWire(value: unknown): value is RoomActor {
  return (
    isRecord(value) &&
    isNonEmptyString(value['id']) &&
    isNonEmptyString(value['clientId'])
  );
}

function isLogEntryWire(value: unknown): value is LogEntry {
  if (!isRecord(value)) return false;
  const seq = value['seq'];
  if (!isFiniteNumber(seq) || seq < 0) return false;
  if (!isMessageEnvelope(value['event'])) return false;
  const actor = value['actor'];
  if (actor !== undefined && !isRoomActorWire(actor)) return false;
  const ts = value['ts'];
  return ts === undefined || isFiniteNumber(ts);
}

function parseClientSync(
  raw: Record<string, unknown>
): ClientToServerWire | null {
  const fromSeq = raw['fromSeq'];
  if (!isFiniteNumber(fromSeq) || fromSeq < 0) return null;
  return {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.sync,
    fromSeq: Math.floor(fromSeq),
  };
}

function parseCommandEnvelope(
  raw: Record<string, unknown>
): { id: string; ts: number; payload: unknown } | null {
  const id = raw['id'];
  const ts = raw['ts'];
  if (!isNonEmptyString(id) || !isFiniteNumber(ts)) return null;
  if (!('payload' in raw)) return null;
  return { id, ts, payload: raw['payload'] };
}

function parseClientCommand(
  raw: Record<string, unknown>
): ClientToServerWire | null {
  const envelope = parseCommandEnvelope(raw);
  if (envelope === null || !isClientCommandId(envelope.id)) return null;
  return {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.command,
    id: envelope.id,
    ts: envelope.ts,
    payload: envelope.payload,
  };
}

function parseClientSignal(
  raw: Record<string, unknown>
): ClientToServerWire | null {
  const envelope = parseCommandEnvelope(raw);
  if (envelope === null || envelope.id.length > MAX_WIRE_ID_LENGTH) return null;
  if (!isMessageEnvelope(envelope.payload)) return null;
  return {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.signal,
    id: envelope.id,
    ts: envelope.ts,
    payload: envelope.payload,
  };
}

export function parseClientToServerWire(
  raw: unknown
): ClientToServerWire | null {
  if (!isRecord(raw) || raw['v'] !== WIRE_VERSION) return null;
  switch (raw['kind']) {
    case ROOM_WIRE_KIND.ping:
      return PING_FRAME;
    case ROOM_WIRE_KIND.sync:
      return parseClientSync(raw);
    case ROOM_WIRE_KIND.command:
      return parseClientCommand(raw);
    case ROOM_WIRE_KIND.signal:
      return parseClientSignal(raw);
    default:
      return null;
  }
}

function parseWireArray<T>(
  raw: unknown,
  isItem: (value: unknown) => value is T
): T[] | null {
  if (!Array.isArray(raw)) return null;
  const items: T[] = [];
  for (const item of raw) {
    if (!isItem(item)) return null;
    items.push(item);
  }
  return items;
}

function parseWelcomeWire(
  raw: Record<string, unknown>
): ServerToClientWire | null {
  const fromSeq = raw['fromSeq'];
  const lastSeq = raw['lastSeq'];
  if (!isFiniteNumber(fromSeq) || !isFiniteNumber(lastSeq)) return null;
  const entries = parseWireArray(raw['entries'], isLogEntryWire);
  if (entries === null) return null;
  return {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.welcome,
    fromSeq: Math.floor(fromSeq),
    lastSeq: Math.floor(lastSeq),
    entries,
  };
}

function parseCommittedWire(
  raw: Record<string, unknown>
): ServerToClientWire | null {
  const entries = parseWireArray(raw['entries'], isLogEntryWire);
  if (entries === null) return null;
  const commandId = raw['commandId'];
  if (commandId !== undefined && typeof commandId !== 'string') return null;
  if (isNonEmptyString(commandId)) {
    return {
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.committed,
      commandId,
      entries,
    };
  }
  return { v: WIRE_VERSION, kind: ROOM_WIRE_KIND.committed, entries };
}

function parseRejectedWire(
  raw: Record<string, unknown>
): ServerToClientWire | null {
  const commandId = raw['commandId'];
  const error = raw['error'];
  if (!isNonEmptyString(commandId) || !isRoomErrorWire(error)) return null;
  return { v: WIRE_VERSION, kind: ROOM_WIRE_KIND.rejected, commandId, error };
}

function parseRosterWire(
  raw: Record<string, unknown>
): ServerToClientWire | null {
  const clients = parseWireArray(raw['clients'], isRoomActorWire);
  if (clients === null) return null;
  return {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.roster,
    clients,
  };
}

export function parseServerToClientWire(
  raw: unknown
): ServerToClientWire | null {
  if (!isRecord(raw) || raw['v'] !== WIRE_VERSION) return null;
  switch (raw['kind']) {
    case ROOM_WIRE_KIND.pong:
      return PONG_FRAME;
    case ROOM_WIRE_KIND.welcome:
      return parseWelcomeWire(raw);
    case ROOM_WIRE_KIND.committed:
      return parseCommittedWire(raw);
    case ROOM_WIRE_KIND.rejected:
      return parseRejectedWire(raw);
    case ROOM_WIRE_KIND.roster:
      return parseRosterWire(raw);
    case ROOM_WIRE_KIND.signal:
      return isMessageEnvelope(raw['payload'])
        ? {
            v: WIRE_VERSION,
            kind: ROOM_WIRE_KIND.signal,
            payload: raw['payload'],
          }
        : null;
    default:
      return null;
  }
}

const encodedFrames = new WeakMap<object, string>();

export function encodeServerFrame(frame: unknown): string {
  if (typeof frame !== 'object' || frame === null) return JSON.stringify(frame);
  const cached = encodedFrames.get(frame);
  if (cached !== undefined) return cached;
  const text = JSON.stringify(frame);
  encodedFrames.set(frame, text);
  return text;
}
