// @io-wall-ok timers filesystem
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fieldOf } from '@libs/infra-server-ts/wire-shape';
import type { Target, TofuPaths } from '@libs/infra-shared-ts/tofu-command';
import {
  localBackendOverride,
  migrateStateArgs,
  outputArgs,
  stackDir,
} from '@libs/infra-shared-ts/tofu-command';
import { writeLine } from './stdout-line';
import { fail, spawnTool, tofu } from './tofu-process';

const OVERRIDE = 'zz_local_backend_override.tf';
const MIGRATE_ATTEMPTS = 6;
const MIGRATE_BACKOFF_MS = 10_000;

export function localStatePath(paths: TofuPaths): string {
  return join(paths.cacheDir, 'bootstrap-first-run.tfstate');
}

export function hasUnmigratedLocalState(paths: TofuPaths): boolean {
  return existsSync(localStatePath(paths));
}

export function useLocalBackend(paths: TofuPaths): void {
  writeFileSync(
    join(stackDir(paths, 'bootstrap'), OVERRIDE),
    localBackendOverride(localStatePath(paths))
  );
}

export function dropLocalBackend(paths: TofuPaths): void {
  rmSync(join(stackDir(paths, 'bootstrap'), OVERRIDE), { force: true });
}

export async function migrateToBucket(
  paths: TofuPaths,
  target: Target,
  env: Record<string, string>
): Promise<void> {
  const shown = spawnTool('tofu', outputArgs(paths, target), {
    env,
    capture: true,
  });
  if (shown.status !== 0)
    fail(`bootstrap: tofu output failed: ${shown.stderr}`);
  const outputs: unknown = JSON.parse(shown.stdout);
  const accessKeyId = String(
    fieldOf(fieldOf(outputs, 'state_access_key_id'), 'value') ?? ''
  );
  const secretAccessKey = String(
    fieldOf(fieldOf(outputs, 'state_secret_access_key'), 'value') ?? ''
  );
  if (accessKeyId.length === 0 || secretAccessKey.length === 0) {
    writeLine(
      `[infra] bootstrap: state bucket not created yet; state stays at ${localStatePath(paths)} for the next run`
    );
    return;
  }
  const credentials = {
    ...env,
    AWS_ACCESS_KEY_ID: accessKeyId,
    AWS_SECRET_ACCESS_KEY: secretAccessKey,
  };
  dropLocalBackend(paths);
  for (let attempt = 1; attempt <= MIGRATE_ATTEMPTS; attempt += 1) {
    if (tofu(migrateStateArgs(paths, target), credentials) === 0) {
      rmSync(localStatePath(paths), { force: true });
      rmSync(`${localStatePath(paths)}.backup`, { force: true });
      writeLine('[infra] bootstrap: state migrated into the state bucket');
      return;
    }
    await Bun.sleep(MIGRATE_BACKOFF_MS * attempt);
  }
  fail(
    `bootstrap: could not migrate state into the bucket; the applied state is kept at ${localStatePath(paths)} — rerun \`tofu.ts apply --stack bootstrap\` once TOFU_STATE_* are in the secrets store`
  );
}
