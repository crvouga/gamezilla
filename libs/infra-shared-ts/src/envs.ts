import prd from '../tofu/envs/prd.tfvars.json';
import type { EnvFile, EnvProtection } from './env-file';
import { oauthCallbackOrigin, parseEnvFile } from './env-file';

export const ENV_SOURCES: Readonly<Record<string, unknown>> = { prd };

export const ENV_FILES: Readonly<Record<string, EnvFile>> = Object.fromEntries(
  Object.entries(ENV_SOURCES).map(([name, source]) => [
    name,
    parseEnvFile(source, `tofu/envs/${name}.tfvars.json`),
  ])
);

export function envFile(name: string): EnvFile {
  const file = ENV_FILES[name];
  if (file === undefined) {
    throw new Error(
      `No provisioned environment "${name}" (known: ${Object.keys(ENV_FILES).join(', ')})`
    );
  }
  return file;
}

export type SecretsEnv = {
  readonly env: string;
  readonly githubEnvironment: string;
  readonly protection: EnvProtection;
  readonly oauthCallbackOrigin: string;
};

export const LOCAL_SECRETS_ENV = 'dev';

export const LOCAL_API_ORIGIN = 'http://localhost:8788';

const LOCAL: SecretsEnv = {
  env: LOCAL_SECRETS_ENV,
  githubEnvironment: 'development',
  protection: 'standard',
  oauthCallbackOrigin: LOCAL_API_ORIGIN,
};

export const SECRETS_ENVS: Readonly<Record<string, SecretsEnv>> = {
  [LOCAL.env]: LOCAL,
  ...Object.fromEntries(
    Object.values(ENV_FILES).map((file) => [
      file.env,
      {
        env: file.env,
        githubEnvironment: file.suffix,
        protection: file.protection,
        oauthCallbackOrigin: oauthCallbackOrigin(file),
      },
    ])
  ),
};

export function secretsEnv(name: string): SecretsEnv {
  const env = SECRETS_ENVS[name];
  if (env === undefined) {
    throw new Error(
      `No secrets environment "${name}" (known: ${Object.keys(SECRETS_ENVS).join(', ')})`
    );
  }
  return env;
}

export const PRODUCTION_ENV_NAMES: readonly string[] = Object.values(
  SECRETS_ENVS
)
  .filter((env) => env.protection === 'production')
  .map((env) => env.env);
