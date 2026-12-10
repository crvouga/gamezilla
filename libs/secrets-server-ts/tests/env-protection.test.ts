import { describe, expect, test } from 'bun:test';
import {
  ENV_FILES,
  LOCAL_SECRETS_ENV,
  PRODUCTION_ENV_NAMES,
  SECRETS_ENVS,
  type SecretsEnv,
} from '@libs/infra-shared-ts/envs';
import { ObservabilitySecretName } from '@libs/observability-shared-ts/secret-names';
import { SECRETS } from '@libs/secrets-server-ts/registry';
import { validateSecretOrError } from '@libs/secrets-shared-ts/secret';
import { REPO_SECRETS_ENVS } from '@libs/secrets-shared-ts/secrets-envs';
import { SHARED_SECRETS_ENV } from '@libs/secrets-shared-ts/shared-secrets';

function synthetic(
  name: string,
  protection: SecretsEnv['protection']
): SecretsEnv {
  return {
    env: name,
    githubEnvironment: name,
    protection,
    oauthCallbackOrigin: `https://api.${name}.example.test`,
  };
}

const collector = SECRETS.find(
  (s) => s.name === ObservabilitySecretName.collectorUrl
);

describe('secrets and environment protection', () => {
  test('every provisioned env and the local one are secrets envs, plus the shared one; production ones and shared are never cached', () => {
    expect([...REPO_SECRETS_ENVS.all].sort()).toEqual(
      [...Object.keys(SECRETS_ENVS), SHARED_SECRETS_ENV].sort()
    );
    expect(REPO_SECRETS_ENVS.production).toEqual([
      ...PRODUCTION_ENV_NAMES,
      SHARED_SECRETS_ENV,
    ]);
  });

  test('the local secrets env is the only one with no provisioned environment, and it is never production', () => {
    expect(Object.keys(SECRETS_ENVS).sort()).toEqual(
      [...Object.keys(ENV_FILES), LOCAL_SECRETS_ENV].sort()
    );
    expect(SECRETS_ENVS[LOCAL_SECRETS_ENV]).toMatchObject({
      githubEnvironment: 'development',
      protection: 'standard',
    });
  });
});

describe('secret validators and environment protection', () => {
  test('validators treat a new standard env as non-production, whatever its name', async () => {
    expect(collector).toBeDefined();
    if (collector === undefined) return;
    const plainHttp = 'http://collector.internal:4318/v1/traces';
    for (const name of ['staging', 'prd-mirror']) {
      expect(
        await validateSecretOrError(collector, {
          env: synthetic(name, 'standard'),
          secretValue: plainHttp,
          secrets: new Map(),
        })
      ).toBeNull();
    }
    expect(
      await validateSecretOrError(collector, {
        env: synthetic('live', 'production'),
        secretValue: plainHttp,
        secrets: new Map(),
      })
    ).toMatch(/https:\/\/ in production/);
  });

  test('the read-only database url is checked by shape and is not pinged', async () => {
    const readonly = SECRETS.find(
      (s) => s.name === ObservabilitySecretName.readonlyDatabaseUrl
    );
    expect(readonly?.optional).toBe(true);
    expect(readonly?.managedBy).toBe('tofu');
    if (readonly === undefined) return;
    const env = synthetic('live', 'production');
    expect(
      await validateSecretOrError(readonly, {
        env,
        secretValue: 'postgresql://obs_read:secret@db.example/neondb',
        secrets: new Map(),
      })
    ).toBeNull();
    expect(
      await validateSecretOrError(readonly, {
        env,
        secretValue: 'https://tempo.example',
        secrets: new Map(),
      })
    ).toMatch(/postgres/);
  });
});
