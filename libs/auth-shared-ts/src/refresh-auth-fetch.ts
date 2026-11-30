import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';

const X_ANON_ID = 'x-anon-id';

export type RefreshAuthArgs = {
  apiUrl: string;
  bearerToken: string;
  deviceId: string;
  fetchFn: HttpFetch;
  deviceSnapshot: Record<string, string>;
};

export type RefreshAuthResult = {
  accountId: string;
};

export class RefreshAuthError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'RefreshAuthError';
    this.status = status;
  }
}

export function isUnauthorizedRefreshError(err: unknown): boolean {
  return (
    err instanceof RefreshAuthError &&
    (err.status === 401 || err.status === 403)
  );
}

export async function refreshAuth(
  args: RefreshAuthArgs
): Promise<RefreshAuthResult> {
  const { apiUrl, bearerToken, deviceId, fetchFn, deviceSnapshot } = args;
  const base = apiUrl.replace(/\/$/, '');
  const res = await fetchFn(`${base}/api/identity/refresh`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${bearerToken}`,
      [X_ANON_ID]: deviceId,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      device: deviceSnapshot,
    }),
  });
  const text = await res.text();
  let json: unknown;
  try {
    json = text.length > 0 ? (JSON.parse(text) as unknown) : null;
  } catch {
    throw new RefreshAuthError(
      res.status,
      `auth/refresh response was not JSON (status ${String(res.status)}): ${text}`
    );
  }
  if (!res.ok) {
    assert.record(json, 'auth/refresh error body');
    const err = json['error'];
    throw new RefreshAuthError(
      res.status,
      typeof err === 'string'
        ? err
        : `auth/refresh failed (${String(res.status)}): ${text}`
    );
  }
  if (json === null || typeof json !== 'object' || Array.isArray(json)) {
    throw new RefreshAuthError(
      401,
      `auth/refresh empty/non-object body (status ${String(res.status)}, bytes ${String(text.length)}): ${text}`
    );
  }
  assert.record(json, 'auth/refresh success body');
  const accountId = json['accountId'];
  assert.string(accountId, 'auth/refresh accountId');
  return { accountId };
}
