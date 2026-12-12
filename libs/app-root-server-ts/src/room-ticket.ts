import { requireRequestStore } from '@libs/app-root-shared-ts/request-scope';
import { AUTH_SECRET } from '@libs/secrets-shared-ts/auth-secrets';

const ROOM_TICKET_LIFETIME_MS = 60_000;
const MAX_ROOM_TICKET_LENGTH = 4096;
const ROOM_TICKET_PATTERN = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

type RoomTicketClaims = {
  readonly accountId: string;
  readonly deviceId: string;
  readonly topic: string;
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
  claims: Omit<RoomTicketClaims, 'expiresAtMs'>
): Promise<string> {
  const { clock } = requireRequestStore();
  const expiresAtMs = clock.now() + ROOM_TICKET_LIFETIME_MS;
  const payload = encodeBase64Url(
    encoder.encode(JSON.stringify({ ...claims, expiresAtMs }))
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
    'expiresAtMs' in claims &&
    typeof claims.expiresAtMs === 'number' &&
    Number.isFinite(claims.expiresAtMs) &&
    claims.expiresAtMs > nowMs
  );
}

export async function verifyRoomTicket(
  ticket: string,
  topic: string
): Promise<RoomTicketClaims | null> {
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
    const claims: unknown = JSON.parse(
      decoder.decode(decodeBase64Url(payload))
    );
    return validClaims(claims, topic, requireRequestStore().clock.now())
      ? claims
      : null;
  } catch {
    return null;
  }
}
