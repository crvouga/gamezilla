// @io-wall-ok process
import { join } from 'node:path';
import { REPO_SECRETS_ENVS } from '@libs/secrets-shared-ts/secrets-envs';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { createRepoTreeObjectStore } from '@pkgs/object-store-node-fs-server-ts/repo-tree-store';
import { runWithSecrets } from '@pkgs/secret-provider-server-ts/run-with-secrets';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const childArgs = process.argv.slice(2);
const clock = wallClock;
const nowMs = clock.now();

process.exit(
  await runWithSecrets({
    repoRoot: REPO_ROOT,
    configStore: createRepoTreeObjectStore({ rootDir: REPO_ROOT }),
    childArgs:
      childArgs.length === 0
        ? []
        : [
            process.execPath,
            join(import.meta.dirname, 'configured-command.ts'),
            ...childArgs,
          ],
    envs: REPO_SECRETS_ENVS,
    nowMs,
    nowIso: new Date(nowMs).toISOString(),
  })
);
