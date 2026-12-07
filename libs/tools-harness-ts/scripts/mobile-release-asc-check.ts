// @io-wall-ok filesystem network clock
import { sign } from 'node:crypto';
import { readFileSync } from 'node:fs';

function countAppsData(raw: unknown): number {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return 0;
  const data = new Map(Object.entries(raw)).get('data');
  return Array.isArray(data) ? data.length : 0;
}

export async function verifyAppStoreConnectKey(params: {
  readonly keyId: string;
  readonly issuerId: string;
  readonly p8Path: string;
  readonly bundleId: string;
}): Promise<{ readonly ok: boolean; readonly message: string }> {
  const key = readFileSync(params.p8Path);
  const encode = (data: unknown) =>
    Buffer.from(JSON.stringify(data)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = `${encode({ alg: 'ES256', kid: params.keyId, typ: 'JWT' })}.${encode(
    {
      iss: params.issuerId,
      iat: now,
      exp: now + 300,
      aud: 'appstoreconnect-v1',
    }
  )}`;
  const sig = sign('sha256', Buffer.from(payload), {
    key,
    dsaEncoding: 'ieee-p1363',
  }).toString('base64url');
  const url = new URL('https://api.appstoreconnect.apple.com/v1/apps');
  url.searchParams.set('filter[bundleId]', params.bundleId);
  const response = await fetch(url, {
    redirect: 'error',
    headers: { Authorization: `Bearer ${payload}.${sig}` },
  });
  if (!response.ok) {
    return {
      ok: false,
      message: `App Store Connect API returned HTTP ${response.status} (check Key ID, Issuer ID, and .p8 file).`,
    };
  }
  const count = countAppsData(await response.json());
  if (count !== 1) {
    return {
      ok: false,
      message: `Authenticated with App Store Connect, but found ${count} apps for bundle ID ${params.bundleId} (expected 1). Create the app record in App Store Connect first.`,
    };
  }
  return {
    ok: true,
    message: `Verified App Store Connect API key and app record for ${params.bundleId}.`,
  };
}
