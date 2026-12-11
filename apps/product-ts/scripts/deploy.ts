#!/usr/bin/env bun
// @io-wall-ok filesystem process environment
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { requireReleaseWorkflow } from '@libs/infra-server-ts/release-context';
import {
  activeEnvFile,
  goLiveAppWorker,
  uploadAppWorker,
} from '@libs/infra-server-ts/worker-deploy';
import {
  assertRoomNamespacePreserved,
  assertWorkerRetirable,
  domainsToMove,
  envDomains,
  retiredWorker,
  roomMigrations,
} from '@libs/infra-shared-ts/worker-lifecycle';
import { mobileAssociations } from '@libs/product-identity-shared-ts/mobile-identity';
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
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
import { createGlobalHttpClient } from '@pkgs/http-client-shared-ts/global';
import { workerState } from '../../../libs/infra-shared-ts/scripts/worker-state';
import { retainedAssetStore } from '../src/retained-asset-store';
import { assertDistBuiltFor } from './dist-commit';
import { distHeadersFile } from './dist-headers';
import { retainReleaseAssets } from './retain-release-assets';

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
  const associations = mobileAssociations(
    PRODUCT,
    process.env['APPLE_APP_ID_PREFIX'],
    process.env['PLAY_APP_SIGNING_CERTIFICATES']
  );
  const directory = join(dist, '.well-known');
  mkdirSync(directory, { recursive: true });
  for (const [name, document] of Object.entries(associations)) {
    writeFileSync(join(directory, name), JSON.stringify(document), 'utf8');
  }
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
  await runAsync('bun', ['run', 'verify:bundle-budget'], {
    cwd: productDir,
    label: 'product-worker: web bundle budget gate',
  });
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
const route = {
  check: async (): Promise<void> => {
    const moving = domainsToMove(env, await state.domains());
    for (const service of new Set(moving.map((domain) => domain.service)))
      await state.checkDomains(
        service,
        moving.filter((domain) => domain.service === service)
      );
  },
  point: async (): Promise<void> => {
    const domains = await state.domains();
    const moving = domainsToMove(env, domains);
    if (moving.length === 0) return;
    await state.pointDomains(env.worker.name, envDomains(env, domains));
    for (const domain of moving)
      ok('Custom domain', `${domain.hostname} → ${env.worker.name}`);
  },
};
const release = {
  appDir: productDir,
  secrets,
  resources: {
    hyperdriveId: hyperdriveId(),
    roomMigrations: roomMigrations(env, before),
  },
  message: commitHash,
  handover: await handoverPending(),
  route,
};

async function retiredWorkerLeft(): Promise<string | undefined> {
  const retired = retiredWorker(env);
  return retired !== undefined && (await state.scriptExists(retired))
    ? retired
    : undefined;
}

async function handoverPending(): Promise<boolean> {
  return (
    !(await state.scriptExists(env.worker.name)) ||
    domainsToMove(env, await state.domains()).length > 0 ||
    (await retiredWorkerLeft()) !== undefined
  );
}

async function deleteRetiredWorker(): Promise<void> {
  const retired = await retiredWorkerLeft();
  if (retired === undefined) return;
  assertWorkerRetirable(
    retired,
    await state.namespaces(),
    await state.domains()
  );
  await state.deleteScript(retired);
  ok('Previous Worker', `deleted ${retired}`);
}

if (phase === 'upload') {
  const upload = await (async () => {
    try {
      await checkBuiltWeb(commitHash);
      const assets = await retainedAssetStore(
        process.env,
        createGlobalHttpClient()
      );
      if (assets === null)
        throw new Error('Release asset storage requires S3 credentials');
      await retainReleaseAssets(join(productDir, 'dist'), assets);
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
    await deleteRetiredWorker();
  } finally {
    cleanupProductDist();
  }
  ok(
    'Application Worker',
    `released to ${env.env} (${commitHash.slice(0, 12)})`
  );
}
