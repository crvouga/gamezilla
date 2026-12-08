import { describe, expect, test } from 'bun:test';
import { FOUNDATION_SECRETS } from '@libs/infra-shared-ts/foundation-secrets';
import { SECRETS } from '@libs/secrets-server-ts/registry';
import { fetchSecret } from '@libs/secrets-server-ts/secrets-io';

const byName = new Map(SECRETS.map((s) => [s.name, s]));

describe('OpenTofu secrets ↔ @libs/secrets registry', () => {
  test('the secrets OpenTofu writes are exactly the registry secrets marked managedBy tofu', () => {
    const written = [
      ...FOUNDATION_SECRETS.generated,
      ...FOUNDATION_SECRETS.derived,
      ...FOUNDATION_SECRETS.bootstrap,
      ...FOUNDATION_SECRETS.shared_derived,
    ].sort();
    const managed = SECRETS.filter((s) => s.managedBy === 'tofu')
      .map((s) => s.name)
      .sort();
    expect(written).toEqual(managed);
  });

  test('every human secret OpenTofu asserts is a registry secret a person enters', () => {
    for (const name of FOUNDATION_SECRETS.human) {
      expect({ name, managedBy: byName.get(name)?.managedBy }).toEqual({
        name,
        managedBy: null,
      });
    }
  });

  test('every shared secret is a registry secret a person enters', () => {
    for (const name of FOUNDATION_SECRETS.shared) {
      expect({ name, managedBy: byName.get(name)?.managedBy }).toEqual({
        name,
        managedBy: null,
      });
    }
  });

  test('a secret is shared, generated, derived or human — never two of them', () => {
    const all = [
      ...FOUNDATION_SECRETS.human,
      ...FOUNDATION_SECRETS.shared,
      ...FOUNDATION_SECRETS.generated,
      ...FOUNDATION_SECRETS.derived,
      ...FOUNDATION_SECRETS.bootstrap,
      ...FOUNDATION_SECRETS.shared_derived,
    ];
    expect(all.length).toBe(new Set(all).size);
  });
});

test('the GitHub dispatch token is an optional shared secret stored as GH_DISPATCH_TOKEN and never sent to a Worker', async () => {
  const secret = byName.get('GITHUB_DISPATCH_TOKEN');
  expect(secret?.optional).toBe(true);
  expect(secret?.managedBy).toBeNull();
  expect(secret?.pushToApiWorker).toBe(false);
  expect(secret?.hint).toContain('Contents: Read and write');
  expect(FOUNDATION_SECRETS.shared).toContain('GITHUB_DISPATCH_TOKEN');
  const saved = {
    direct: process.env['GITHUB_DISPATCH_TOKEN'],
    alias: process.env['GH_DISPATCH_TOKEN'],
  };
  try {
    delete process.env['GITHUB_DISPATCH_TOKEN'];
    process.env['GH_DISPATCH_TOKEN'] = 'from-github-secret';
    expect(await fetchSecret('GITHUB_DISPATCH_TOKEN')).toBe(
      'from-github-secret'
    );
  } finally {
    for (const [name, value] of [
      ['GITHUB_DISPATCH_TOKEN', saved.direct],
      ['GH_DISPATCH_TOKEN', saved.alias],
    ] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
