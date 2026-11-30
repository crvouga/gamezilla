#!/usr/bin/env bun
// @io-wall-ok — deploy CLI entry.
/**
 * Releases the application Worker for the environment in `SECRETS_ENV`: one
 * version with assets, API, rooms and schedules, in two phases.
 *
 *   deploy.ts upload    uploads the version (no traffic) while the database
 *                       migrates (`@apps/product-ts#release:upload`)
 *   deploy.ts go-live   after the migration: deploys it at 100%, smoke-checks
 *                       and rolls back on failure (`@apps/product-ts#deploy`)
 *
 * The assets
 * are the ones Turbo's `@apps/product-ts#build` left in `dist`, built for this
 * environment's API and commit; they are deployed as they are, never rebuilt.
 * Hostnames belong to the OpenTofu edge stack (`infra.yml`).
 */
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { requireReleaseWorkflow } from '@libs/infra-server-ts/release-context';
import {
  activeEnvFile,
  goLiveAppWorker,
  uploadAppWorker,
} from '@libs/infra-server-ts/worker-deploy';
import {
  assertRoomNamespacePreserved,
  roomMigrations,
} from '@libs/infra-shared-ts/worker-lifecycle';
import { ok } from '@libs/secrets-server-ts/fmt';
import { REPO_ROOT } from '@libs/secrets-server-ts/paths';
import { runAsync, runCapture } from '@libs/secrets-server-ts/subprocess';
import {
  hyperdriveId,
  workerSecrets,
} from '@libs/secrets-server-ts/worker-secrets';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { COMMIT_HASH_HEX_REGEX } from '@pkgs/git-shared-ts/git';
import { workerState } from '../../../libs/infra-shared-ts/scripts/worker-state';
import { assertDistBuiltFor } from './dist-commit';
import { distHeadersFile } from './dist-headers';

const productDir = join(import.meta.dirname, '..');

function resolveCommitHash(): string {
  const rawSha = runCapture('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT });
  const commitHash = rawSha.trim().toLowerCase();
  assert.ok(
    COMMIT_HASH_HEX_REGEX.test(commitHash),
    'product-worker: git HEAD must be a valid lowercase hex commit SHA',
    { rawSha }
  );
  return commitHash;
}

function cleanupProductDist(): void {
  removeTree(join(productDir, 'dist'));
}

function writeDistHeaders(): void {
  const dist = join(productDir, 'dist');
  const files = readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(dist.length + 1)
        .replaceAll('\\', '/')
    );
  writeFileSync(join(dist, '_headers'), distHeadersFile(files), 'utf8');
}

async function checkBuiltWeb(commitHash: string): Promise<void> {
  const apiUrl = `https://${activeEnvFile().hosts.api}`;
  assertDistBuiltFor(join(productDir, 'dist'), commitHash);
  writeDistHeaders();
  await runAsync(
    'bun',
    ['run', 'verify:live-dist', '--', `--expected-origin=${apiUrl}`],
    {
      cwd: productDir,
      label: 'product-worker: live web dist API URL gate',
    }
  );
}

const phase = process.argv[2];
assert.ok(
  phase === 'upload' || phase === 'go-live',
  'product-worker: deploy.ts takes `upload` or `go-live`',
  { phase }
);
requireReleaseWorkflow(process.env);
const commitHash = resolveCommitHash();
const env = activeEnvFile();
const secrets = { ...(await workerSecrets()), BUILD_SHA: commitHash };
const state = workerState(env);
const before = await state.namespaces();
const release = {
  appDir: productDir,
  secrets,
  resources: {
    hyperdriveId: hyperdriveId(),
    roomMigrations: roomMigrations(env, before),
  },
  message: commitHash,
};

if (phase === 'upload') {
  const upload = await (async () => {
    try {
      await checkBuiltWeb(commitHash);
      return await uploadAppWorker(release);
    } catch (error) {
      cleanupProductDist();
      throw error;
    }
  })();
  ok(
    'Application Worker',
    upload.mode === 'version'
      ? `uploaded version ${upload.versionId}`
      : 'carries a Durable Object migration; ships at go-live'
  );
} else {
  try {
    const result = await goLiveAppWorker(release);
    ok('Application Worker', `version ${result.versionId}`);
    assertRoomNamespacePreserved(env, before, await state.namespaces());
  } finally {
    cleanupProductDist();
  }
  ok(
    'Application Worker',
    `released to ${env.env} (${commitHash.slice(0, 12)})`
  );
}
