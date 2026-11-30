/**
 * Does Google still accept the app's OAuth client? Finishing a sign-in trades
 * Google's one-time code for tokens with the client id, secret and registered
 * callback. Trading a code Google never issued proves the rest without a
 * person: Google answers `invalid_grant` only once the client, its secret and
 * its callback all pass, and names whichever of them failed otherwise.
 */

import type { EnvFile } from '@libs/infra-shared-ts/env-file';
import { oauthCallbackOrigin } from '@libs/infra-shared-ts/env-file';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';

/** Google's token endpoint, where the Worker redeems a sign-in's code. */
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

/** Where the Worker mounts Google's callback under the callback origin. */
const GOOGLE_CALLBACK_PATH = '/api/auth/callback/google';

/** A PKCE verifier of legal length; the Worker sends one with every code. */
const PROBE_CODE_VERIFIER = 'health-probe-code-verifier-0123456789abcdefghijk';

/** The redirect URI the Worker registers with Google for `env`. */
export function googleRedirectUri(env: EnvFile): string {
  return `${oauthCallbackOrigin(env)}${GOOGLE_CALLBACK_PATH}`;
}

export type GoogleClientVerdict =
  | { readonly recognised: true }
  | { readonly recognised: false; readonly reason: string };

function field(body: unknown, key: string): string {
  if (body === null || typeof body !== 'object') return '';
  const value = (body as Record<string, unknown>)[key];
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

/**
 * Google's answer to a code it never issued. Recognised only on
 * `invalid_grant`: the client and secret passed and just the code was bad.
 */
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

/** Trade `code`, which Google never issued, the way the Worker trades a real one. */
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
