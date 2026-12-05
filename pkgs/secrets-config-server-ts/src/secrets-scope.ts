// @io-wall-ok environment
import { join } from 'node:path';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type {
  ResolvedSecretsScope,
  SecretsConfigFile,
} from '@pkgs/secrets-config-shared-ts/defaults';
import { SECRETS_DEFAULTS } from '@pkgs/secrets-config-shared-ts/defaults';

const DEFAULT_PROJECT_ID = 'github';

function readTrimmedEnv(name: string): string {
  return (process.env[name] ?? '').trim();
}

export function resolveSecretsConfigPath(repoRoot: string): string {
  return join(repoRoot, 'package.json');
}

export async function readSecretsConfig(
  _store: ObjectStore
): Promise<SecretsConfigFile> {
  const projectId = readTrimmedEnv('GITHUB_REPOSITORY') || DEFAULT_PROJECT_ID;
  const env = readTrimmedEnv('SECRETS_ENV');
  return {
    projectId,
    ...(env.length > 0 ? { environment: env } : {}),
  };
}

export async function resolveSecretsScope(
  store: ObjectStore,
  envOverride?: string | null
): Promise<ResolvedSecretsScope> {
  const file = await readSecretsConfig(store);
  const override = envOverride?.trim();
  const env =
    override && override.length > 0
      ? override
      : (file.environment ?? SECRETS_DEFAULTS.env);
  return {
    projectId: file.projectId,
    env,
    endpoint: null,
  };
}
