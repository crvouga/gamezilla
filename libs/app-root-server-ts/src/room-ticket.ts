import { requireRequestStore } from '@libs/app-root-shared-ts/request-scope';
import { AUTH_SECRET } from '@libs/secrets-shared-ts/auth-secrets';
import sql from '@pkgs/sql-root-shared-ts/sql';

const ROOM_TICKET_LIFETIME_MS = 60_000;
const MAX_ROOM_TICKET_LENGTH = 4096;
const ROOM_TICKET_PATTERN = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

type RoomTicketClaims = {
  readonly accountId: string;
  readonly deviceId: string;
  readonly topic: string;
  readonly jti: string;
  readonly expiresAtMs: number;
};

function encodeBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const bytes = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(bytes, (char) => char.charCodeAt(0));
}

async function roomTicketKey(): Promise<CryptoKey> {
  const { secretStore } = requireRequestStore();
  const secret = await secretStore.getRequired(AUTH_SECRET.name);
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret.readSecretValue()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

function signedPayload(payload: string): Uint8Array<ArrayBuffer> {
  return encoder.encode(`room-ticket:v1.${payload}`);
}

export async function mintRoomTicket(
  claims: Omit<RoomTicketClaims, 'jti' | 'expiresAtMs'>
): Promise<string> {
  const { clock, createId } = requireRequestStore();
  const jti = createId();
  const expiresAtMs = clock.now() + ROOM_TICKET_LIFETIME_MS;
  const payload = encodeBase64Url(
    encoder.encode(JSON.stringify({ ...claims, jti, expiresAtMs }))
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    await roomTicketKey(),
    signedPayload(payload)
  );
  return `${payload}.${encodeBase64Url(new Uint8Array(signature))}`;
}

function hasRoomIdentity(
  claims: unknown
): claims is Pick<RoomTicketClaims, 'accountId' | 'deviceId'> {
  return (
    typeof claims === 'object' &&
    claims !== null &&
    'accountId' in claims &&
    typeof claims.accountId === 'string' &&
    claims.accountId.length > 0 &&
    'deviceId' in claims &&
    typeof claims.deviceId === 'string'
  );
}

function validClaims(
  claims: unknown,
  topic: string,
  nowMs: number
): claims is RoomTicketClaims {
  return (
    hasRoomIdentity(claims) &&
    'topic' in claims &&
    claims.topic === topic &&
    'jti' in claims &&
    typeof claims.jti === 'string' &&
    claims.jti.length > 0 &&
    'expiresAtMs' in claims &&
    typeof claims.expiresAtMs === 'number' &&
    Number.isFinite(claims.expiresAtMs) &&
    claims.expiresAtMs > nowMs
  );
}

async function consumeRoomTicket(
  claims: RoomTicketClaims,
  nowMs: number
): Promise<boolean> {
  const { sqlClient } = requireRequestStore();
  const retainedThrough = new Date(
    nowMs - ROOM_TICKET_LIFETIME_MS
  ).toISOString();
  const expiresAt = new Date(claims.expiresAtMs).toISOString();
  return sqlClient.transaction(async (tx) => {
    await tx.run(sql`
      DELETE FROM auth_consumed_room_tickets
      WHERE expires_at <= ${retainedThrough}
    `);
    const inserted = await tx.query(sql<{ id: string }>`
      INSERT INTO auth_consumed_room_tickets (id, expires_at)
      VALUES (${claims.jti}, ${expiresAt})
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    `);
    return inserted.length === 1;
  });
}

async function readSignedClaims(ticket: string): Promise<unknown> {
  if (ticket.length > MAX_ROOM_TICKET_LENGTH) return null;
  const [matched, payload, encodedSignature] =
    ROOM_TICKET_PATTERN.exec(ticket) ?? [];
  if (
    matched !== ticket ||
    payload === undefined ||
    encodedSignature === undefined
  )
    return null;
  const key = await roomTicketKey();
  try {
    const signature = decodeBase64Url(encodedSignature);
    if (encodeBase64Url(signature) !== encodedSignature) return null;
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      signature,
      signedPayload(payload)
    );
    if (!valid) return null;
    return JSON.parse(decoder.decode(decodeBase64Url(payload)));
  } catch {
    return null;
  }
}

export async function verifyRoomTicket(
  ticket: string,
  topic: string
): Promise<RoomTicketClaims | null> {
  const claims = await readSignedClaims(ticket);
  const { clock } = requireRequestStore();
  const nowMs = clock.now();
  if (!validClaims(claims, topic, nowMs)) return null;
  if (!(await consumeRoomTicket(claims, nowMs))) return null;
  return claims.expiresAtMs > clock.now() ? claims : null;
}
