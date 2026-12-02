#!/usr/bin/env bun
// @io-wall-ok filesystem process environment
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EnvFile } from '@libs/infra-shared-ts/env-file';
import { ENV_FILES } from '@libs/infra-shared-ts/envs';
import type { WranglerConfig } from '@libs/infra-shared-ts/wrangler';
import { renderWranglerConfig } from '@libs/infra-shared-ts/wrangler';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { requireRecord } from './json-shape';

const PACKAGE_DIR = join(import.meta.dir, '..');
const PLACEHOLDER_HYPERDRIVE_ID = '0'.repeat(32);

function checkRenderedConfig(
  base: WranglerConfig,
  cacheDir: string,
  name: string,
  env: EnvFile
): boolean {
  const outDir = join(cacheDir, 'rendered-worker-bundle');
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
  if (result.status === 0) {
    process.stdout.write(
      `rendered worker: ${name} config accepted by wrangler\n`
    );
    return true;
  }
  process.stderr.write(result.stdout + result.stderr);
  console.error(`rendered worker: wrangler rejects the ${name} config`);
  return false;
}

function verifyRenderedWorker(): number {
  const base: WranglerConfig = requireRecord(
    Bun.TOML.parse(readFileSync(join(PACKAGE_DIR, 'wrangler.toml'), 'utf8')),
    'wrangler.toml'
  );
  const cacheDir = join(PACKAGE_DIR, '.cache');
  mkdirSync(cacheDir, { recursive: true });
  const outDir = join(cacheDir, 'rendered-worker-bundle');
  const accepted = Object.entries(ENV_FILES).map(([name, env]) =>
    checkRenderedConfig(base, cacheDir, name, env)
  );
  removeTree(outDir);
  return accepted.every(Boolean) ? 0 : 1;
}

process.exit(verifyRenderedWorker());
