import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '../../..');

// regression: cd-local-deployment-side-channel
test('the local release runner refuses before launching credential or deployment tasks', () => {
  const manifest = JSON.parse(
    readFileSync(join(ROOT, 'package.json'), 'utf8')
  ) as {
    scripts: Record<string, string>;
  };
  expect(manifest.scripts['deploy:local']).toBe(
    'turbo run //#task:deploy:local --'
  );
  expect(manifest.scripts['task:deploy:local']).toBe(
    'bun run apps/product-ts/scripts/release.ts'
  );
  const result = Bun.spawnSync(
    [process.execPath, join(ROOT, 'apps/product-ts/scripts/release.ts')],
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
