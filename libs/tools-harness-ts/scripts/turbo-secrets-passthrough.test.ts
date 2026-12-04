import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SECRETS } from '@libs/secrets-server-ts/registry';
import { asRecord, asStringArray, requiredField } from './json-checks';

const REPO_ROOT = join(import.meta.dirname, '../../..');

function loadPassThroughEnv(): readonly string[] {
  const turbo = asRecord(
    JSON.parse(readFileSync(join(REPO_ROOT, 'turbo.json'), 'utf8')),
    'turbo.json'
  );
  return requiredField(
    turbo,
    'globalPassThroughEnv',
    asStringArray,
    'turbo.json'
  );
}

function passesThrough(name: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) =>
    pattern.endsWith('*')
      ? name.startsWith(pattern.slice(0, -1))
      : name === pattern
  );
}

describe('turbo globalPassThroughEnv', () => {
  // regression: turbo-strips-tofu-secrets
  test('passes the OpenTofu state and PlanetScale secrets through', () => {
    const patterns = loadPassThroughEnv();
    expect(
      [
        'TOFU_STATE_PASSPHRASE',
        'TOFU_STATE_ACCESS_KEY_ID',
        'TOFU_STATE_SECRET_ACCESS_KEY',
        'PLANETSCALE_SERVICE_TOKEN_ID',
        'PLANETSCALE_SERVICE_TOKEN',
      ].filter((name) => !passesThrough(name, patterns))
    ).toEqual([]);
  });

  // regression: turbo-strips-ci-provider-context
  test('passes GitHub tokens and run context to tasks', () => {
    const patterns = loadPassThroughEnv();
    expect(
      [
        'GH_TOKEN',
        'GITHUB_REPOSITORY',
        'GITHUB_RUN_ID',
        'GITHUB_RUN_ATTEMPT',
      ].filter((name) => !passesThrough(name, patterns))
    ).toEqual([]);
  });

  // regression: puzzle-import-secret-passthrough
  test('passes every registry secret through the global pass-through env', () => {
    const patterns = loadPassThroughEnv();
    expect(
      SECRETS.map((s) => s.name).filter(
        (name) => !passesThrough(name, patterns)
      )
    ).toEqual([]);
  });
});
