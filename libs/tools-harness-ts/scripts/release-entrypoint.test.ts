import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { requireRecord, requireStringRecord } from './checked-json';

const ROOT = join(import.meta.dirname, '../../..');

test('the local release runner refuses before launching credential or deployment tasks', () => {
  const manifest = requireRecord(
    JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')),
    'package.json'
  );
  const scripts = requireStringRecord(
    manifest['scripts'],
    'package.json scripts'
  );
  expect(scripts['deploy:local']).toBe('turbo run //#task:deploy:local --');
  expect(scripts['task:deploy:local']).toBe(
    'bun run apps/product-ts/scripts/release.ts'
  );
  const result = Bun.spawnSync(
    [
      process.execPath,
      join(ROOT, 'apps/product-ts/scripts/release.ts'),
      'build',
    ],
    {
      cwd: ROOT,
      env: { ...process.env, GITHUB_ACTIONS: 'false', SECRETS_ENV: 'prd' },
      stdout: 'pipe',
      stderr: 'pipe',
    }
  );
  expect(result.exitCode).not.toBe(0);
  expect(result.stderr.toString()).toContain('Release workflow on main');
});
