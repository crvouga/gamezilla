// @io-wall-ok network
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import {
  MINTED_TOKEN_EXPIRES_AT,
  resolveInfisicalAccessTokenForWrites,
} from '@pkgs/secret-provider-server-ts/oidc-access-token';

const ENV_KEYS = [
  'GITHUB_ACTIONS',
  'GITHUB_REPOSITORY',
  'INFISICAL_OIDC_AUDIENCE',
  'SECRETS_OIDC_AUDIENCE',
  'ACTIONS_ID_TOKEN_REQUEST_URL',
  'ACTIONS_ID_TOKEN_REQUEST_TOKEN',
  'SECRETS_IDENTITY_ID',
  'SECRETS_TOKEN',
  'INFISICAL_TOKEN',
  'INFISICAL_ACCESS_TOKEN',
  'SECRETS_ADDR',
  'SECRETS_PROJECT_ID',
  MINTED_TOKEN_EXPIRES_AT,
] as const;

const START = new Date('2026-09-28T00:00:00Z');
const MINUTE = 60_000;

const fixture: {
  saved: Record<string, string | undefined>;
  server: ReturnType<typeof Bun.serve> | null;
  logins: number;
  now: number;
} = { saved: {}, server: null, logins: 0, now: 0 };

function serverBaseUrl(): string {
  return `http://127.0.0.1:${String(present(fixture.server, 'OIDC test server').port)}`;
}

async function configStore(): Promise<ObjectStoreImplInMemory> {
  const store = new ObjectStoreImplInMemory();
  const config = {
    projectId: '26137c60-8dea-4d95-a8a3-30901615b026',
    environment: 'dev',
    endpoint: serverBaseUrl(),
  };
  await store.put(
    '.secrets.json',
    new TextEncoder().encode(JSON.stringify(config)),
    'application/json'
  );
  return store;
}

function advanceTo(ms: number): void {
  fixture.now = START.getTime() + ms;
}

async function resolve(): Promise<string | null> {
  return resolveInfisicalAccessTokenForWrites({
    repoRoot: '/repo',
    configStore: await configStore(),
    clock: { now: () => fixture.now },
  });
}

beforeEach(() => {
  fixture.saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  fixture.logins = 0;
  fixture.server = Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === '/github-oidc') {
        if (url.searchParams.get('audience') !== 'https://github.com/acme-org')
          return new Response('wrong audience', { status: 400 });
        return Response.json({ value: 'github-jwt' });
      }
      if (url.pathname === '/api/v1/auth/oidc-auth/login') {
        fixture.logins += 1;
        return Response.json({
          accessToken: `minted-${fixture.logins}`,
          expiresIn: 600,
        });
      }
      return new Response('not found', { status: 404 });
    },
  });
  fixture.now = START.getTime();
});

afterEach(() => {
  fixture.server?.stop(true);
  for (const k of ENV_KEYS) {
    if (fixture.saved[k] === undefined) delete process.env[k];
    else process.env[k] = fixture.saved[k];
  }
});

describe('in GitHub Actions', () => {
  beforeEach(() => {
    process.env['GITHUB_ACTIONS'] = 'true';
    process.env['GITHUB_REPOSITORY'] = 'acme-org/acme';
    process.env['ACTIONS_ID_TOKEN_REQUEST_URL'] =
      `${serverBaseUrl()}/github-oidc?x=1`;
    process.env['ACTIONS_ID_TOKEN_REQUEST_TOKEN'] = 'request-token';
    process.env['SECRETS_IDENTITY_ID'] = 'identity-1';
  });

  // regression: ci-provider-native-oidc-queryless-url
  test('requests the repository audience when the native OIDC URL has no query', async () => {
    process.env['ACTIONS_ID_TOKEN_REQUEST_URL'] =
      `${serverBaseUrl()}/github-oidc`;
    expect(await resolve()).toBe('minted-1');
  });

  test('mints a token and publishes it for the CLI and tooling', async () => {
    expect(await resolve()).toBe('minted-1');
    expect(process.env['INFISICAL_TOKEN']).toBe('minted-1');
    expect(process.env['SECRETS_TOKEN']).toBe('minted-1');
    expect(process.env[MINTED_TOKEN_EXPIRES_AT]).toBe(
      String(START.getTime() + 10 * MINUTE)
    );
  });

  test('reuses the minted token while it is valid', async () => {
    await resolve();
    advanceTo(8 * MINUTE);
    expect(await resolve()).toBe('minted-1');
    expect(fixture.logins).toBe(1);
  });

  // regression: infisical-ci-token-expired
  test('mints a new token before the old one expires', async () => {
    await resolve();
    advanceTo(9.5 * MINUTE);
    expect(await resolve()).toBe('minted-2');
    expect(process.env['INFISICAL_TOKEN']).toBe('minted-2');
    expect(process.env['SECRETS_TOKEN']).toBe('minted-2');
    expect(fixture.logins).toBe(2);
  });

  test("never replaces the caller's own token", async () => {
    process.env['SECRETS_TOKEN'] = 'callers-own';
    advanceTo(60 * MINUTE);
    expect(await resolve()).toBe('callers-own');
    expect(fixture.logins).toBe(0);
  });
});

test('outside GitHub Actions an expiring minted token is still returned', async () => {
  process.env['INFISICAL_TOKEN'] = 'inherited';
  process.env[MINTED_TOKEN_EXPIRES_AT] = String(START.getTime());
  expect(await resolve()).toBe('inherited');
  expect(fixture.logins).toBe(0);
});
