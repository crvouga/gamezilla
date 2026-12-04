#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { join } from 'node:path';
import { ENV_FILES } from '@libs/infra-shared-ts/envs';
import { NAMESPACE } from '@libs/product-identity-shared-ts/product-identity';
import { ok, warn } from '@libs/secrets-server-ts/fmt';
import { fieldOf, stringOf } from '@libs/secrets-server-ts/json-shape';
import {
  deleteSecretIn,
  exportOwnSecretsLive,
  setSecretIn,
} from '@libs/secrets-server-ts/secrets-io';
import { validateSecretOrError } from '@libs/secrets-shared-ts/secret';
import { SHARED_SECRETS_ENV } from '@libs/secrets-shared-ts/shared-secrets';
import { TURBO_TEAM, TURBO_TOKEN } from '@libs/secrets-shared-ts/turbo-token';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { capture, run, which } from '@pkgs/os-server-ts/command';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const TOKEN_NAME = `${NAMESPACE} turbo remote cache (${TURBO_TEAM})`;
const RETIRED_SECRETS = ['TURBO_API'] as const;

type VercelToken = { readonly id: string; readonly name: string };

function vercel(args: readonly string[]): string {
  const result = capture('vercel', [...args, '--non-interactive']);
  if (result.status !== 0)
    throw new Error(
      `vercel ${args.join(' ')} exited ${String(result.status)}: ${result.stderr.trim()}`
    );
  return result.stdout;
}

function isVercelToken(value: unknown): value is VercelToken {
  return (
    typeof fieldOf(value, 'id') === 'string' &&
    typeof fieldOf(value, 'name') === 'string'
  );
}

function parseTokenList(data: unknown): readonly VercelToken[] {
  const tokens = fieldOf(data, 'tokens');
  if (Array.isArray(tokens) && tokens.every(isVercelToken)) return tokens;
  throw new Error('vercel tokens list returned no token list');
}

function listTokens(): readonly VercelToken[] {
  const data: unknown = JSON.parse(vercel(['tokens', 'list', '--json']));
  return parseTokenList(data);
}

function createToken(): { readonly id: string; readonly value: string } {
  const created: unknown = JSON.parse(
    vercel(['tokens', 'create', TOKEN_NAME, '--json', '--scope', TURBO_TEAM])
  );
  const value = stringOf(fieldOf(created, 'bearerToken')).trim();
  const id = stringOf(fieldOf(fieldOf(created, 'token'), 'id'));
  if (value === '' || id === '')
    throw new Error('vercel tokens create returned no token');
  return { id, value };
}

function revokeToken(id: string): void {
  vercel(['tokens', 'remove', id]);
}

async function writeToken(value: string): Promise<void> {
  const shared = new Map(await exportOwnSecretsLive(SHARED_SECRETS_ENV));
  const error = await validateSecretOrError(TURBO_TOKEN, {
    env: present(ENV_FILES['dev'], "ENV_FILES['dev']"),
    secretValue: value,
    secrets: shared,
  });
  if (error !== null) throw new Error(`TURBO_TOKEN: ${error}`);
  await setSecretIn(SHARED_SECRETS_ENV, TURBO_TOKEN.name, value);
  ok(TURBO_TOKEN.name, `written to secrets env ${SHARED_SECRETS_ENV}`);
}

async function pruneSecrets(): Promise<void> {
  for (const env of [SHARED_SECRETS_ENV, ...Object.keys(ENV_FILES)]) {
    const own = await exportOwnSecretsLive(env);
    const names = [
      ...RETIRED_SECRETS,
      ...(env === SHARED_SECRETS_ENV ? [] : [TURBO_TOKEN.name]),
    ];
    for (const name of names.filter((name) => own.has(name))) {
      await deleteSecretIn(env, name);
      ok(name, `deleted from secrets env ${env}`);
    }
  }
}

async function main(): Promise<number> {
  const login = !process.argv.includes('--no-login');
  if (process.argv.includes('--stdin')) {
    await writeToken((await Bun.stdin.text()).trim());
    await pruneSecrets();
    return finish(login);
  }
  if (!which('vercel')) {
    console.error('turbo-token-rotate: the Vercel CLI is not on PATH');
    return 1;
  }
  const account = capture('vercel', ['whoami']);
  if (account.status !== 0) {
    console.error('turbo-token-rotate: run `vercel login` first');
    return 1;
  }
  ok('vercel', `logged in as ${account.stdout.trim()}`);

  const earlier = listTokens().filter((token) => token.name === TOKEN_NAME);
  const token = createToken();
  ok('vercel', `created token "${TOKEN_NAME}"`);
  try {
    await writeToken(token.value);
  } catch (error) {
    revokeToken(token.id);
    warn('vercel', 'revoked the token it could not write');
    throw error;
  }
  await pruneSecrets();
  for (const { id } of earlier) {
    revokeToken(id);
    ok('vercel', `revoked earlier token ${id}`);
  }

  return finish(login);
}

function finish(login: boolean): number {
  run('bun', ['run', 'secrets:pull'], { cwd: REPO_ROOT });
  if (!login) return 0;
  if (process.stdin.isTTY !== true) {
    warn('turbo login', 'no terminal; run `turbo login` yourself');
    return 0;
  }
  run('turbo', ['login'], { cwd: REPO_ROOT });
  return 0;
}

process.exit(await main());
