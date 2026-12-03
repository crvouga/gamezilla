#!/usr/bin/env bun
// @io-wall-ok filesystem process environment
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ENV_FILES } from '@libs/infra-shared-ts/envs';
import type { WranglerConfig } from '@libs/infra-shared-ts/wrangler';
import { renderWranglerConfig } from '@libs/infra-shared-ts/wrangler';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';

const PACKAGE_DIR = join(import.meta.dir, '..');
const PLACEHOLDER_HYPERDRIVE_ID = '0'.repeat(32);

const base = Bun.TOML.parse(
  readFileSync(join(PACKAGE_DIR, 'wrangler.toml'), 'utf8')
) as WranglerConfig;
const cacheDir = join(PACKAGE_DIR, '.cache');
mkdirSync(cacheDir, { recursive: true });
const outDir = join(cacheDir, 'rendered-worker-bundle');

let failed = false;
for (const [name, env] of Object.entries(ENV_FILES)) {
  const config = join(cacheDir, `wrangler.rendered-${name}.json`);
  writeFileSync(
    config,
    JSON.stringify(
      renderWranglerConfig(base, env, {
        hyperdriveId: PLACEHOLDER_HYPERDRIVE_ID,
      }),
      null,
      2
    )
  );
  removeTree(outDir);
  const result = spawnSync(
    'wrangler',
    ['deploy', '--dry-run', '--config', config, '--outdir', outDir],
    {
      cwd: PACKAGE_DIR,
      encoding: 'utf8',
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
    }
  );
  rmSync(config, { force: true });
  if (result.status !== 0) {
    process.stderr.write(result.stdout + result.stderr);
    console.error(`rendered worker: wrangler rejects the ${name} config`);
    failed = true;
  } else {
    console.log(`rendered worker: ${name} config accepted by wrangler`);
  }
}
removeTree(outDir);
process.exit(failed ? 1 : 0);
