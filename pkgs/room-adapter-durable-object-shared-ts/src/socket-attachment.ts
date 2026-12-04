import type { RoomModuleName } from '@pkgs/room-root-shared-ts/types';
import { parseRoomModuleName } from '@pkgs/room-root-shared-ts/types';

export type RoomSocketAttachment = {
  readonly connId: string;
  readonly identityRaw: string;
  readonly clientId: string;
  readonly moduleName: RoomModuleName;
  readonly topic: string;
  readonly traceparent: string | null;
  readonly grants: readonly string[];
};

type HibernatableWebSocket = WebSocket & {
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
};

function isHibernatable(ws: WebSocket): ws is HibernatableWebSocket {
  return (
    'serializeAttachment' in ws &&
    'deserializeAttachment' in ws &&
    typeof ws.serializeAttachment === 'function' &&
    typeof ws.deserializeAttachment === 'function'
  );
}

function asHibernatable(ws: WebSocket): HibernatableWebSocket {
  if (!isHibernatable(ws)) {
    throw new Error('WebSocket does not support hibernatable attachments');
  }
  return ws;
}

export function writeRoomSocketAttachment(
  ws: WebSocket,
  attachment: RoomSocketAttachment
): void {
  asHibernatable(ws).serializeAttachment(attachment);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function readNonEmptyString(
  raw: Record<string, unknown>,
  key: string
): string | null {
  const value = raw[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function resolveAttachmentClientId(
  raw: Record<string, unknown>,
  connId: string
): string {
  const clientIdRaw = raw['clientId'];
  return typeof clientIdRaw === 'string' && clientIdRaw.length > 0
    ? clientIdRaw
    : connId;
}

function readGrants(raw: Record<string, unknown>): readonly string[] {
  const grants = raw['grants'];
  if (!Array.isArray(grants)) return [];
  return grants.filter((g): g is string => typeof g === 'string');
}

export function readRoomSocketAttachment(
  ws: WebSocket
): RoomSocketAttachment | null {
  const raw = asHibernatable(ws).deserializeAttachment();
  if (!isRecord(raw)) return null;
  const connId = readNonEmptyString(raw, 'connId');
  const identityRaw = readNonEmptyString(raw, 'identityRaw');
  const topic = readNonEmptyString(raw, 'topic');
  const moduleNameRaw = raw['moduleName'];
  const traceparentRaw = raw['traceparent'];
  if (connId === null || identityRaw === null || topic === null) return null;
  if (typeof moduleNameRaw !== 'string') return null;
  if (traceparentRaw !== null && typeof traceparentRaw !== 'string')
    return null;
  const moduleName = parseRoomModuleName(moduleNameRaw);
  if (moduleName === null) return null;
  return {
    connId,
    identityRaw,
    clientId: resolveAttachmentClientId(raw, connId),
    moduleName,
    topic,
    traceparent: traceparentRaw,
    grants: readGrants(raw),
  };
}
