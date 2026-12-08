// @io-wall-ok process environment
import { spawnSync } from 'node:child_process';
import { ENV_FILES } from '@libs/infra-shared-ts/envs';
import { FOUNDATION_SECRETS } from '@libs/infra-shared-ts/foundation-secrets';
import { GITHUB_REPOSITORY } from '@libs/infra-shared-ts/global';
import { activeEnvFile } from '@libs/secrets-shared-ts/secret';
import { REPO_ROOT } from './paths';

const REPO_LEVEL_SECRETS = new Set<string>(['TURBO_TOKEN']);

const VARIABLE_NAMES = new Set<string>([
  'ADSENSE_CLIENT_ID',
  'CLOUDFLARE_ACCOUNT_ID',
  'OPENAI_BASE_URL',
  'PRODUCT_IDENTITY_JSON',
  'STRIPE_PUBLISHABLE_KEY',
  'WEB_CLIENT_GOOGLE_CLIENT_ID',
  ...FOUNDATION_SECRETS.derived_variables,
  ...FOUNDATION_SECRETS.shared_derived_variables,
]);

const GITHUB_SECRET_ALIAS: Readonly<Record<string, string>> = {
  GITHUB_ADMIN_TOKEN: 'GH_ADMIN_TOKEN',
  GITHUB_DISPATCH_TOKEN: 'GH_DISPATCH_TOKEN',
};

function githubSecretName(name: string): string {
  return GITHUB_SECRET_ALIAS[name] ?? name;
}

function githubEnvFor(env?: string): string | null {
  const resolved = (env ?? activeEnvFile().env).trim();
  if (resolved === 'shared' || resolved === 'prd') return 'production';
  const entry = ENV_FILES[resolved];
  return entry?.suffix ?? resolved;
}

function isVariable(name: string): boolean {
  return VARIABLE_NAMES.has(name);
}

function runGh(
  args: readonly string[],
  input?: string
): {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
} {
  const result = spawnSync('gh', [...args], {
    cwd: REPO_ROOT,
    env: process.env,
    encoding: 'utf8',
    input,
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function envSnapshot(): Map<string, string> {
  const map = new Map<string, string>();
  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v === 'string' && v.length > 0) map.set(k, v);
  }
  return map;
}

export function _resetSecretAdminStoreForTesting(): void {}

export async function fetchSecret(name: string): Promise<string> {
  const value = process.env[name];
  if (typeof value === 'string' && value.trim().length > 0) return value;
  const alias = GITHUB_SECRET_ALIAS[name];
  if (alias !== undefined) {
    const aliased = process.env[alias];
    if (typeof aliased === 'string' && aliased.trim().length > 0)
      return aliased;
  }
  throw new Error(
    `Secret ${name} is not set in the environment. Inject it via GitHub Actions Secrets/Variables or export it locally.`
  );
}

export async function secretExists(name: string): Promise<boolean> {
  const value = process.env[name];
  if (typeof value === 'string' && value.trim().length > 0) return true;
  const alias = GITHUB_SECRET_ALIAS[name];
  if (alias !== undefined) {
    const aliased = process.env[alias];
    if (typeof aliased === 'string' && aliased.trim().length > 0) return true;
  }
  return false;
}

export async function setSecretIn(
  env: string,
  name: string,
  value: string
): Promise<void> {
  const kind = isVariable(name) ? 'variable' : 'secret';
  const remoteName = kind === 'secret' ? githubSecretName(name) : name;
  const args = [kind, 'set', remoteName, '-R', GITHUB_REPOSITORY];
  if (!REPO_LEVEL_SECRETS.has(name) && name !== 'PRODUCT_IDENTITY_JSON') {
    const ghEnv = githubEnvFor(env);
    if (ghEnv !== null) args.push('--env', ghEnv);
  }
  const result = runGh(args, value);
  if (result.status !== 0) {
    throw new Error(
      `gh ${kind} set ${remoteName} failed (${String(result.status)}): ${result.stderr.trim()}`
    );
  }
}

export async function setSecret(name: string, value: string): Promise<void> {
  await setSecretIn(activeEnvFile().env, name, value);
}

export async function deleteSecretIn(env: string, name: string): Promise<void> {
  const kind = isVariable(name) ? 'variable' : 'secret';
  const remoteName = kind === 'secret' ? githubSecretName(name) : name;
  const args = [kind, 'delete', remoteName, '-R', GITHUB_REPOSITORY];
  if (!REPO_LEVEL_SECRETS.has(name) && name !== 'PRODUCT_IDENTITY_JSON') {
    const ghEnv = githubEnvFor(env);
    if (ghEnv !== null) args.push('--env', ghEnv);
  }
  const result = runGh(args);
  if (result.status !== 0) {
    throw new Error(
      `gh ${kind} delete ${remoteName} failed (${String(result.status)}): ${result.stderr.trim()}`
    );
  }
}

export async function deleteSecret(name: string): Promise<void> {
  await deleteSecretIn(activeEnvFile().env, name);
}

export async function fetchSecretFrom(
  _env: string,
  name: string
): Promise<string> {
  return fetchSecret(name);
}

export async function exportSecretsMapLive(
  _envOverride?: string
): Promise<ReadonlyMap<string, string>> {
  return envSnapshot();
}

export async function exportSecretsMap(
  envOverride?: string
): Promise<ReadonlyMap<string, string>> {
  return exportSecretsMapLive(envOverride);
}

export async function exportOwnSecretsLive(
  _env: string
): Promise<ReadonlyMap<string, string>> {
  return envSnapshot();
}

export async function listSecretNames(
  envOverride?: string
): Promise<ReadonlyArray<string>> {
  return [...(await exportSecretsMap(envOverride)).keys()];
}

export async function listSecretNamesLive(
  envOverride?: string
): Promise<ReadonlyArray<string>> {
  return [...(await exportSecretsMapLive(envOverride)).keys()];
}
