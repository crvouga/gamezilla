import { describe, expect, test } from 'bun:test';
import {
  LOCAL_API_ORIGIN,
  LOCAL_SECRETS_ENV,
  secretsEnv,
} from '@libs/infra-shared-ts/envs';
import {
  classifyGoogleCodeExchange,
  exchangeUnissuedGoogleCode,
  GOOGLE_TOKEN_URL,
  googleRedirectUri,
} from '@libs/secrets-shared-ts/google-oauth-client';

const answer = (body: Record<string, string>): string => JSON.stringify(body);

describe('classifyGoogleCodeExchange', () => {
  test('an unissued code refused as invalid_grant means Google accepts the client', () => {
    expect(
      classifyGoogleCodeExchange(
        400,
        answer({
          error: 'invalid_grant',
          error_description: 'Malformed auth code.',
        })
      )
    ).toEqual({ recognised: true });
  });

  test.each([
    ['invalid_client', 401, 'invalid_client'],
    ['unauthorized_client', 400, 'unauthorized_client'],
    ['redirect_uri_mismatch', 400, 'redirect_uri_mismatch'],
  ])(
    '%s names the refusal and Google’s description',
    (error, status, named) => {
      const verdict = classifyGoogleCodeExchange(
        status,
        answer({ error, error_description: 'The OAuth client was not found.' })
      );
      expect(verdict.recognised).toBe(false);
      if (verdict.recognised) return;
      expect(verdict.reason).toContain(named);
      expect(verdict.reason).toContain('The OAuth client was not found.');
    }
  );

  test('any other error fails with its status and error', () => {
    const verdict = classifyGoogleCodeExchange(
      400,
      answer({ error: 'invalid_request' })
    );
    expect(verdict).toEqual({
      recognised: false,
      reason:
        'Google answered an unissued code with HTTP 400 (invalid_request), not invalid_grant',
    });
  });

  test('a body that is not JSON fails with its text', () => {
    const verdict = classifyGoogleCodeExchange(502, 'Bad Gateway');
    expect(verdict).toEqual({
      recognised: false,
      reason:
        'Google answered an unissued code with HTTP 502 (Bad Gateway), not invalid_grant',
    });
  });

  test('tokens for an unissued code are not a pass', () => {
    const verdict = classifyGoogleCodeExchange(
      200,
      answer({ access_token: 'x' })
    );
    expect(verdict.recognised).toBe(false);
  });
});

describe('exchangeUnissuedGoogleCode', () => {
  test('redeems the code at the token endpoint the way the Worker does', async () => {
    const sent: { url: string; init: RequestInit | undefined }[] = [];
    const verdict = await exchangeUnissuedGoogleCode({
      http: {
        fetch: (input, init) => {
          sent.push({ url: String(input), init });
          return Promise.resolve(
            new Response(answer({ error: 'invalid_grant' }), { status: 400 })
          );
        },
      },
      clientId: 'client-id',
      clientSecret: 'client-secret',
      redirectUri: 'https://auth.example/api/auth/callback/google',
      code: 'unissued',
    });
    expect(verdict).toEqual({ recognised: true });
    expect(sent.map((s) => [s.url, s.init?.method])).toEqual([
      [GOOGLE_TOKEN_URL, 'POST'],
    ]);
    const form = new URLSearchParams(String(sent[0]?.init?.body));
    expect(Object.fromEntries(form)).toMatchObject({
      client_id: 'client-id',
      client_secret: 'client-secret',
      code: 'unissued',
      grant_type: 'authorization_code',
      redirect_uri: 'https://auth.example/api/auth/callback/google',
    });
    expect((form.get('code_verifier') ?? '').length).toBeGreaterThanOrEqual(43);
  });
});

test('the redirect URI is the Worker’s Google callback on the callback origin', () => {
  const uri = new URL(googleRedirectUri(secretsEnv('prd')));
  expect(uri.protocol).toBe('https:');
  expect(uri.pathname).toBe('/api/auth/callback/google');
  expect(googleRedirectUri(secretsEnv(LOCAL_SECRETS_ENV))).toBe(
    `${LOCAL_API_ORIGIN}/api/auth/callback/google`
  );
});
