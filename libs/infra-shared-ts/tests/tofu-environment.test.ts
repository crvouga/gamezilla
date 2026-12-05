import { describe, expect, test } from 'bun:test';
import {
  missingSecretsMessage,
  tofuEnvironment,
} from '@libs/infra-shared-ts/tofu-command';

const PATHS = { tofuDir: '/tofu', cacheDir: '/cache' };
const foundation = { stack: 'foundation' as const, env: 'dev' };

function baseSecrets(): Record<string, string> {
  return {
    TOFU_STATE_PASSPHRASE: 'pass',
    CLOUDFLARE_API_TOKEN: 'cf',
    TOFU_STATE_ACCESS_KEY_ID: 'state-id',
    TOFU_STATE_SECRET_ACCESS_KEY: 'state-secret',
    PLANETSCALE_SERVICE_TOKEN_ID: 'ps-id',
    PLANETSCALE_SERVICE_TOKEN: 'ps-token',
    GRAFANA_CLOUD_API_TOKEN: 'graf',
    GITHUB_ADMIN_TOKEN: 'gh-admin',
  };
}

describe('tofuEnvironment', () => {
  test('keeps the R2 state keys in AWS_ACCESS_KEY_ID', () => {
    const { env, missing } = tofuEnvironment(
      {
        ...baseSecrets(),
        AWS_ACCESS_KEY_ID: 'other-id',
        AWS_SECRET_ACCESS_KEY: 'other-secret',
      },
      PATHS,
      foundation
    );
    expect(missing).toEqual([]);
    expect(env['AWS_ACCESS_KEY_ID']).toBe('state-id');
    expect(env['AWS_SECRET_ACCESS_KEY']).toBe('state-secret');
    expect(env['PLANETSCALE_SERVICE_TOKEN_ID']).toBe('ps-id');
  });

  test('no stack asks for cloud provider credentials beyond its secrets', () => {
    for (const target of [
      foundation,
      { stack: 'fleet' as const, env: null },
      { stack: 'bootstrap' as const, env: null },
    ]) {
      const { env } = tofuEnvironment(
        { ...baseSecrets(), GITHUB_ADMIN_TOKEN: 'gh' },
        PATHS,
        target
      );
      expect(
        Object.keys(env).filter((name) => name.startsWith('TF_VAR_aws_'))
      ).toEqual([]);
    }
  });

  test('a missing state key points at the bootstrap', () => {
    const { TOFU_STATE_ACCESS_KEY_ID: _, ...secrets } = baseSecrets();
    const { missing } = tofuEnvironment(secrets, PATHS, foundation);
    expect(missing).toEqual(['TOFU_STATE_ACCESS_KEY_ID']);
    expect(missingSecretsMessage('foundation', missing)).toContain(
      'infra:bootstrap'
    );
  });

  test('does not ask edge for provider credentials it does not use', () => {
    const { missing } = tofuEnvironment(
      {
        TOFU_STATE_PASSPHRASE: 'pass',
        CLOUDFLARE_API_TOKEN: 'cf',
        TOFU_STATE_ACCESS_KEY_ID: 'state-id',
        TOFU_STATE_SECRET_ACCESS_KEY: 'state-secret',
      },
      PATHS,
      { stack: 'edge', env: 'dev' }
    );
    expect(missing).toEqual([]);
  });
});
