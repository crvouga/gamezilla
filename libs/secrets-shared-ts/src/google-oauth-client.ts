import type { EnvFile } from '@libs/infra-shared-ts/env-file';
import { oauthCallbackOrigin } from '@libs/infra-shared-ts/env-file';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';

export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

const GOOGLE_CALLBACK_PATH = '/api/auth/callback/google';

const PROBE_CODE_VERIFIER = 'health-probe-code-verifier-0123456789abcdefghijk';

export function googleRedirectUri(env: EnvFile): string {
  return `${oauthCallbackOrigin(env)}${GOOGLE_CALLBACK_PATH}`;
}

export type GoogleClientVerdict =
  | { readonly recognised: true }
  | { readonly recognised: false; readonly reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function field(body: unknown, key: string): string {
  if (!isRecord(body)) return '';
  const value = body[key];
  return typeof value === 'string' ? value : '';
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

const REFUSALS: Readonly<Record<string, string>> = {
  invalid_client:
    'Google does not recognise the OAuth client id and secret (invalid_client)',
  unauthorized_client:
    'Google does not let the OAuth client redeem sign-in codes (unauthorized_client)',
  redirect_uri_mismatch:
    "Google does not accept the app's callback for this client (redirect_uri_mismatch)",
};

export function classifyGoogleCodeExchange(
  status: number,
  text: string
): GoogleClientVerdict {
  const body = parsed(text);
  const error = field(body, 'error');
  if (error === 'invalid_grant') return { recognised: true };
  const description = field(body, 'error_description');
  const detail = description.length > 0 ? `: ${description}` : '';
  const known = REFUSALS[error];
  if (known !== undefined) {
    return { recognised: false, reason: `${known}${detail}` };
  }
  const said =
    error.length > 0 ? `${error}${detail}` : text.trim().slice(0, 200);
  return {
    recognised: false,
    reason: `Google answered an unissued code with HTTP ${String(status)}${said.length > 0 ? ` (${said})` : ''}, not invalid_grant`,
  };
}

export async function exchangeUnissuedGoogleCode(args: {
  readonly http: HttpClient;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
  readonly code: string;
}): Promise<GoogleClientVerdict> {
  const res = await args.http.fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: args.clientId,
      client_secret: args.clientSecret,
      code: args.code,
      code_verifier: PROBE_CODE_VERIFIER,
      grant_type: 'authorization_code',
      redirect_uri: args.redirectUri,
    }).toString(),
  });
  return classifyGoogleCodeExchange(res.status, await res.text());
}
