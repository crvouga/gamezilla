import { afterEach, describe, expect, test } from 'bun:test';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { readSecretsConfig, resolveSecretsScope } from '../src/secrets-scope';

const stubStore: ObjectStore = {
  get: async () => null,
  put: async () => {},
  head: async () => false,
  delete: async () => {},
  deleteMany: async () => {},
  getUri: async () => null,
  listKeys: async () => [],
  withPrefix: () => stubStore,
};

const originalEnv = process.env['SECRETS_ENV'];
const originalRepo = process.env['GITHUB_REPOSITORY'];

afterEach(() => {
  if (originalEnv === undefined) delete process.env['SECRETS_ENV'];
  else process.env['SECRETS_ENV'] = originalEnv;
  if (originalRepo === undefined) delete process.env['GITHUB_REPOSITORY'];
  else process.env['GITHUB_REPOSITORY'] = originalRepo;
});

describe('secrets-scope', () => {
  test('defaults to dev when SECRETS_ENV is unset', async () => {
    delete process.env['SECRETS_ENV'];
    delete process.env['GITHUB_REPOSITORY'];
    const scope = await resolveSecretsScope(stubStore);
    expect(scope).toEqual({
      projectId: 'github',
      env: 'dev',
      endpoint: null,
    });
  });

  test('reads SECRETS_ENV and GITHUB_REPOSITORY from environment', async () => {
    process.env['SECRETS_ENV'] = 'prd';
    process.env['GITHUB_REPOSITORY'] = 'acme/example-repo';
    const config = await readSecretsConfig(stubStore);
    expect(config).toEqual({
      projectId: 'acme/example-repo',
      environment: 'prd',
    });
    const scope = await resolveSecretsScope(stubStore);
    expect(scope.env).toBe('prd');
  });

  test('prefers explicit envOverride over SECRETS_ENV', async () => {
    process.env['SECRETS_ENV'] = 'prd';
    const scope = await resolveSecretsScope(stubStore, 'dev');
    expect(scope.env).toBe('dev');
  });
});
