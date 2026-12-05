import { createHash, X509Certificate } from 'node:crypto';
import {
  compactVerify,
  decodeProtectedHeader,
  importPKCS8,
  importX509,
  type JWTPayload,
  SignJWT,
} from 'jose';
import { isRecord } from './store-offer-map';

export const APPLE_ROOT_CA_G3_SHA256 =
  '63343ABFB89A6A03EBB57E9B3F5FA7BE7C4F5C756F3017B3A8C488C3653E9179';

export type AppleJwsVerifier = (
  jws: string
) => Promise<Record<string, unknown> | null>;

function derBase64ToPem(derBase64: string): string {
  const lines = derBase64.match(/.{1,64}/g) ?? [derBase64];
  return `-----BEGIN CERTIFICATE-----\n${lines.join('\n')}\n-----END CERTIFICATE-----`;
}

function sha256HexUpper(der: Uint8Array): string {
  return createHash('sha256').update(der).digest('hex').toUpperCase();
}

function isCertValidAt(cert: X509Certificate, nowMs: number): boolean {
  const validFrom = Date.parse(cert.validFrom);
  const validTo = Date.parse(cert.validTo);
  return (
    Number.isFinite(validFrom) &&
    Number.isFinite(validTo) &&
    nowMs >= validFrom &&
    nowMs <= validTo
  );
}

function chainSignaturesValid(certs: readonly X509Certificate[]): boolean {
  for (let i = 0; i < certs.length - 1; i += 1) {
    const child = certs[i];
    const parent = certs[i + 1];
    if (child === undefined || parent === undefined) return false;
    if (!child.verify(parent.publicKey)) return false;
  }
  const root = certs[certs.length - 1];
  return root !== undefined && root.verify(root.publicKey);
}

function verifyCertificateChain(
  x5c: readonly string[],
  expectedRootSha256: string,
  nowMs: number
): boolean {
  if (x5c.length < 2) return false;
  const certs = x5c.map(
    (b64) => new X509Certificate(Buffer.from(b64, 'base64'))
  );
  if (!certs.every((cert) => isCertValidAt(cert, nowMs))) return false;
  if (!chainSignaturesValid(certs)) return false;
  const root = certs[certs.length - 1];
  return root !== undefined && sha256HexUpper(root.raw) === expectedRootSha256;
}

export function createAppleJwsVerifier(args: {
  readonly now: () => number;
  readonly expectedRootSha256?: string;
}): AppleJwsVerifier {
  const expectedRoot = args.expectedRootSha256 ?? APPLE_ROOT_CA_G3_SHA256;
  return async (jws: string): Promise<Record<string, unknown> | null> => {
    try {
      const header = decodeProtectedHeader(jws);
      const x5c = header.x5c;
      if (
        header.alg !== 'ES256' ||
        !Array.isArray(x5c) ||
        x5c.some((item) => typeof item !== 'string')
      ) {
        return null;
      }
      if (!verifyCertificateChain(x5c, expectedRoot, args.now())) return null;
      const leafKey = await importX509(derBase64ToPem(x5c[0] ?? ''), 'ES256');
      const { payload } = await compactVerify(jws, leafKey, {
        algorithms: ['ES256'],
      });
      const parsed: unknown = JSON.parse(new TextDecoder().decode(payload));
      return isRecord(parsed) ? parsed : null;
    } catch {
      return null;
    }
  };
}

export async function signEs256Jwt(args: {
  readonly keyId: string;
  readonly privateKeyPem: string;
  readonly payload: JWTPayload;
  readonly nowMs: number;
  readonly ttlSeconds: number;
}): Promise<string> {
  const key = await importPKCS8(args.privateKeyPem, 'ES256');
  const nowSec = Math.floor(args.nowMs / 1000);
  return await new SignJWT(args.payload)
    .setProtectedHeader({ alg: 'ES256', kid: args.keyId, typ: 'JWT' })
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + args.ttlSeconds)
    .sign(key);
}

export async function signRs256Jwt(args: {
  readonly privateKeyPem: string;
  readonly payload: JWTPayload;
  readonly nowMs: number;
  readonly ttlSeconds: number;
}): Promise<string> {
  const key = await importPKCS8(args.privateKeyPem, 'RS256');
  const nowSec = Math.floor(args.nowMs / 1000);
  return await new SignJWT(args.payload)
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + args.ttlSeconds)
    .sign(key);
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}
