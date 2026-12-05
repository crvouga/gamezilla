import type { HttpClient } from '@pkgs/http-client-shared-ts/types';

export const SYNTHETIC_MONITOR_CODE_PATH = '/auth/synthetic-monitor/code';

export type SyntheticMonitorSignInArgs = {
  readonly http: HttpClient;
  readonly apiOrigin: string;
  readonly apiPathPrefix: string;
  readonly token: string;
  readonly peer?: boolean;
  readonly continuationToken?: string;
  readonly callbackUrl: string;
};

export type SyntheticMonitorSignIn = {
  readonly redirectUrl: string;
  readonly continuationToken: string;
};

function readStringField(body: unknown, key: string): string | undefined {
  if (body === null || typeof body !== 'object') return undefined;
  const value: unknown = Reflect.get(body, key);
  return typeof value === 'string' ? value : undefined;
}

export async function requestSyntheticMonitorSignIn(
  args: SyntheticMonitorSignInArgs
): Promise<SyntheticMonitorSignIn> {
  const origin = args.apiOrigin.replace(/\/$/, '');
  const prefix = args.apiPathPrefix.replace(/\/$/, '');
  const url = `${origin}${prefix}${SYNTHETIC_MONITOR_CODE_PATH}`;
  const res = await args.http.fetch(url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${args.token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      callbackUrl: args.callbackUrl,
      ...(args.peer === true ? { peer: true } : {}),
      ...(args.continuationToken === undefined
        ? {}
        : { continuationToken: args.continuationToken }),
    }),
  });
  const body: unknown = await res.json().catch(() => null);
  const redirectUrl = readStringField(body, 'redirectUrl');
  const continuationToken = readStringField(body, 'continuationToken');
  if (
    !res.ok ||
    typeof redirectUrl !== 'string' ||
    typeof continuationToken !== 'string'
  ) {
    throw new Error(
      `synthetic-monitor sign-in refused or incomplete: HTTP ${String(res.status)}`
    );
  }
  return { redirectUrl, continuationToken };
}
