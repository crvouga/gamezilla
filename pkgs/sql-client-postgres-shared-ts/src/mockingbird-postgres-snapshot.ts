import { present } from '@pkgs/assert-root-shared-ts/present';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';

const PGMM_MAGIC0 = 0x50;
const PGMM_MAGIC1 = 0x47;
const PGMM_MAGIC2 = 0x4d;
const PGMM_MAGIC3 = 0x4d;

const SNAPSHOT_KIND = 'mockingbird-postgres';

function hasPgmmMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === PGMM_MAGIC0 &&
    bytes[1] === PGMM_MAGIC1 &&
    bytes[2] === PGMM_MAGIC2 &&
    bytes[3] === PGMM_MAGIC3
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(present(bytes[i], 'bytes[i]'));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function encodeMockingbirdPostgresSnapshotEnvelope(
  pgmm: Uint8Array
): Uint8Array {
  const payload = {
    v: 1 as const,
    kind: SNAPSHOT_KIND,
    pgmmB64: bytesToBase64(pgmm),
  };
  return new TextEncoder().encode(JSON.stringify(payload));
}

function parseSnapshotJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error(
      'SqlClientImplMockingbirdPostgres.importDatabaseBytes: expected JSON mockingbird-postgres snapshot'
    );
  }
}

function readSnapshotPgmmB64(payload: unknown): string | undefined {
  if (payload === null || typeof payload !== 'object') return undefined;
  const v = 'v' in payload ? payload.v : undefined;
  const kind = 'kind' in payload ? payload.kind : undefined;
  const pgmmB64 = 'pgmmB64' in payload ? payload.pgmmB64 : undefined;
  if (v !== 1 || kind !== SNAPSHOT_KIND || typeof pgmmB64 !== 'string') {
    return undefined;
  }
  return pgmmB64;
}

export function parseMockingbirdPostgresSnapshotEnvelope(
  bytes: Uint8Array
): Uint8Array {
  const payload = parseSnapshotJson(bytes);
  const pgmmB64 = readSnapshotPgmmB64(payload);
  if (pgmmB64 === undefined) {
    throw new Error(
      'SqlClientImplMockingbirdPostgres.importDatabaseBytes: unsupported snapshot format'
    );
  }
  const pgmm = base64ToBytes(pgmmB64);
  assert.ok(
    hasPgmmMagic(pgmm),
    'SqlClientImplMockingbirdPostgres.importDatabaseBytes: missing PGMM magic'
  );
  return pgmm;
}
