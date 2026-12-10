import { PRODUCTION_ENV_NAMES, SECRETS_ENVS } from '@libs/infra-shared-ts/envs';
import { SHARED_SECRETS_ENV } from './shared-secrets';

export type SecretsEnvs = {
  readonly all: readonly string[];
  readonly production: readonly string[];
};

export const REPO_SECRETS_ENVS: SecretsEnvs = {
  all: [...Object.keys(SECRETS_ENVS), SHARED_SECRETS_ENV],
  production: [...PRODUCTION_ENV_NAMES, SHARED_SECRETS_ENV],
};
