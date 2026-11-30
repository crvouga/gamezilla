import { ENV_FILES, PRODUCTION_ENV_NAMES } from '@libs/infra-shared-ts/envs';
import type { SecretsEnvs } from '@pkgs/secret-provider-shared-ts/local-secrets-cache';
import { SHARED_SECRETS_ENV } from './shared-secrets';

export const REPO_SECRETS_ENVS: SecretsEnvs = {
  all: [...Object.keys(ENV_FILES), SHARED_SECRETS_ENV],
  production: [...PRODUCTION_ENV_NAMES, SHARED_SECRETS_ENV],
};
