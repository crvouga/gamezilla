// @io-wall-ok — live health: Google OAuth client configuration.
/**
 * `specs/auth/sign-in.feature`. Asks Google directly (no Worker, no sign-in).
 * Its authorize endpoint answers a registered redirect_uri with the sign-in
 * page and an unregistered one with an error page carrying
 * `redirect_uri_mismatch`. Its token endpoint refuses a code it never issued
 * as `invalid_grant` only once the client, its secret and the callback pass.
 */

import { expect } from 'bun:test';
import {
  exchangeUnissuedGoogleCode,
  googleRedirectUri,
} from '@libs/secrets-shared-ts/google-oauth-client';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { Then } from './define';
import { liveSecret } from './live-secrets';
import { requireSecret } from './live-world';

type Verdict =
  | 'accepted'
  | 'redirect_uri_mismatch'
  | 'invalid_client'
  | 'unknown';

/** Google's error redirect carries a base64 protobuf naming the reason. */
function verdictOf(location: string): Verdict {
  const url = new URL(location, 'https://accounts.google.com');
  if (!url.pathname.includes('/oauth/error')) return 'accepted';
  const raw = url.searchParams.get('authError') ?? '';
  const reason = Buffer.from(raw, 'base64').toString('latin1');
  if (reason.includes('redirect_uri_mismatch')) return 'redirect_uri_mismatch';
  if (reason.includes('invalid_client')) return 'invalid_client';
  return 'unknown';
}

async function authorize(
  http: HttpClient,
  clientId: string,
  callback: string
): Promise<Verdict> {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callback,
    response_type: 'code',
    scope: 'openid email profile',
    state: 'health',
    code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    code_challenge_method: 'S256',
  });
  const res = await http.fetch(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    { redirect: 'manual' }
  );
  const location = res.headers.get('location');
  if (res.status !== 302 || location === null) return 'unknown';
  return verdictOf(location);
}

Then(
  'Google agrees to send people back to the app after they sign in',
  async (w) => {
    const callback = googleRedirectUri(w.env);
    const verdict = await authorize(
      w.http,
      requireSecret('WEB_CLIENT_GOOGLE_CLIENT_ID'),
      callback
    );
    expect(
      verdict,
      verdict === 'redirect_uri_mismatch'
        ? `Add "${callback}" to the OAuth client's Authorized redirect URIs: https://console.cloud.google.com/apis/credentials`
        : `Google rejected the OAuth client (${verdict})`
    ).toBe('accepted');
  }
);

/**
 * The Worker redeems a sign-in's code with the client id and secret it was
 * deployed with (the secret store's current values) at the registered
 * callback; this redeems a code Google never issued the same way.
 */
Then(
  'Google recognises the app when it finishes signing a person in',
  async (w) => {
    const verdict = await exchangeUnissuedGoogleCode({
      http: w.http,
      clientId: await liveSecret(w, 'WEB_CLIENT_GOOGLE_CLIENT_ID'),
      clientSecret: await liveSecret(w, 'WEB_CLIENT_GOOGLE_CLIENT_SECRET'),
      redirectUri: googleRedirectUri(w.env),
      code: `unissued-${crypto.randomUUID()}`,
    });
    expect(
      verdict.recognised ? null : verdict.reason,
      'Google refused the OAuth client finishing a sign-in'
    ).toBeNull();
  }
);
