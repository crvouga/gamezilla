// @io-wall-ok network filesystem process environment
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { createNodeFsObjectStore } from '@pkgs/object-store-node-fs-server-ts/impl-node-fs';
import { wallNodeFs } from '@pkgs/object-store-node-fs-server-ts/wall-node-fs';
import { build } from 'vite';
import { bootLocalhostStack } from './boot-stack';
import type { DatabaseLink } from './database-link';
import {
  DOCUMENT_CACHE_CONTROL,
  HASHED_ASSET_CACHE_CONTROL,
  SQLITE_WEB_COEP,
  SQLITE_WEB_COOP,
} from './dist-headers';
import { healthTestArguments } from './health';
import { parseCli, selectSpecs } from './health-scope';
import { LOCAL_MONITOR_TOKEN } from './local-api-env';
import { removeManifest } from './manifest';
import { databaseVerdict, profileOf } from './production-database';
import {
  prepareReleasePublic,
  printReleaseScenarioPasses,
  releaseArtifacts,
  removeReleaseArtifacts,
  writeReleaseStubs,
} from './release-artifacts';
import { printReleasePairingEvidence } from './release-failure-diagnostics';
import { printReleaseQueryEvidence } from './release-query-diagnostics';
import {
  parseReleasePart,
  releaseSpecs,
  splitReleaseSpecs,
} from './release-selection';
import { specProcessExit } from './spec-process';
import { parseStackOptions } from './stack-options';

const PACKAGE_DIR = join(import.meta.dir, '..');
const REPO_ROOT = join(PACKAGE_DIR, '../..');
const part = parseReleasePart(process.argv.slice(2));
const artifacts = releaseArtifacts(PACKAGE_DIR, { part: 3, parts: 1 });
const options = parseStackOptions([
  '--synthetic-population-workers=0',
  '--production-database',
  '--edge-latency-ms=50',
]);
const cli = parseCli(
  process.argv
    .slice(2)
    .filter((arg) => !arg.startsWith('--part=') && arg !== '--game-table')
);

async function buildRelease(apiOrigin: string): Promise<void> {
  prepareReleasePublic(PACKAGE_DIR, artifacts);
  process.env['PRODUCT_PUBLIC_DIR'] = artifacts.publicDir;
  process.env['VITE_API_URL'] = apiOrigin;
  process.env['VITE_TEST_HOOKS'] = '0';
  process.env['VITE_COMMIT_HASH'] = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: REPO_ROOT,
  })
    .toString()
    .trim();
  process.env['VITE_COMMIT_DATE'] = execFileSync(
    'git',
    ['log', '-1', '--format=%cI', 'HEAD'],
    { cwd: REPO_ROOT }
  )
    .toString()
    .trim();
  await build({
    configFile: join(PACKAGE_DIR, 'vite.config.mts'),
    mode: 'production',
    cacheDir: artifacts.viteCacheDir,
    build: { outDir: artifacts.distDir, emptyOutDir: true },
  });
}

function serveRelease(origin: string): ReturnType<typeof Bun.serve> {
  const store = createNodeFsObjectStore({
    rootDir: artifacts.distDir,
    fs: wallNodeFs(),
    layout: 'tree',
  });
  return Bun.serve({
    hostname: '127.0.0.1',
    port: Number(new URL(origin).port),
    async fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname).slice(1);
      if (path.split('/').includes('..'))
        return new Response(null, { status: 400 });
      const file =
        (await store.get(path || 'index.html')) ??
        (request.headers.get('accept')?.includes('text/html')
          ? await store.get('index.html')
          : null);
      if (file === null) return new Response(null, { status: 404 });
      return new Response(file.body, {
        headers: {
          'Content-Type': path.endsWith('.wasm')
            ? 'application/wasm'
            : file.contentType,
          'Cross-Origin-Opener-Policy': SQLITE_WEB_COOP,
          'Cross-Origin-Embedder-Policy': SQLITE_WEB_COEP,
          ...(file.contentType.startsWith('text/html')
            ? { 'Cache-Control': DOCUMENT_CACHE_CONTROL }
            : path.startsWith('assets/')
              ? { 'Cache-Control': HASHED_ASSET_CACHE_CONTROL }
              : {}),
        },
      });
    },
  });
}

function scenarioCount(spec: string): number {
  return (readFileSync(spec, 'utf8').match(/^\s*Scenario/gm) ?? []).length;
}

function specsToRun(): readonly string[] {
  const all = process.argv.includes('--game-table')
    ? releaseSpecs().filter(
        (path) => dirname(path) === join(REPO_ROOT, 'specs/journeys')
      )
    : releaseSpecs();
  if (part === null) return all;
  return splitReleaseSpecs(all, part.parts, scenarioCount)[part.part] ?? [];
}

function journeyStubs(): readonly string[] {
  const selection = selectSpecs({ all: specsToRun(), cli });
  if (!selection.ok) throw new Error(selection.error);
  return writeReleaseStubs(PACKAGE_DIR, selection.specs, artifacts);
}

function databaseExitCode(booted: {
  readonly databaseLink: DatabaseLink | null;
}): number {
  if (booted.databaseLink === null) return 0;
  const summary = booted.databaseLink.summary();
  const verdict = databaseVerdict(summary);
  process.stdout.write(
    `database link: ${String(summary.connections)} requests, at most ${String(summary.peakSessions)} pooled sessions at once; costliest:\n  ${verdict.costliest.join('\n  ')}\n`
  );
  if (!verdict.ok || process.env['STACK_DATABASE_PROFILE'] === '1')
    process.stdout.write(`database link profile:\n${profileOf(summary)}\n`);
  for (const violation of verdict.violations)
    console.error(`database link: ${violation}`);
  return verdict.ok ? 0 : 1;
}

function removeScratch(path: string): void {
  removeTree(path, { whenLocked: 'leave' });
}

async function runReleaseJourneys(): Promise<void> {
  process.env['STACK_DATABASE_PROFILE'] = '1';
  const stack = await bootLocalhostStack(options, true, 'isolated');
  let server: ReturnType<typeof serveRelease> | undefined;
  try {
    await buildRelease(stack.manifest.apiOrigin);
    server = serveRelease(stack.manifest.webOrigin);
    console.log("Opening verification origin", stack.manifest.webOrigin);
    const code = await specProcessExit(
      spawn('bun', healthTestArguments(cli, journeyStubs()), {
        cwd: PACKAGE_DIR,
        stdio: 'inherit',
        env: {
          ...process.env,
          SPEC_WORLD: 'release',
          CRITICAL_JOURNEY_EVIDENCE_DIR: artifacts.evidenceDir,
          SYNTHETIC_MONITOR_TOKEN: LOCAL_MONITOR_TOKEN,
          SPEC_TAGS: '',
          LOCALHOST_STACK_MANIFEST: stack.manifestPath,
        },
      })
    );
    printReleaseScenarioPasses(
      artifacts.reportDir,
      present(process.env['VITE_COMMIT_HASH'], 'VITE_COMMIT_HASH')
    );
    const databaseCode = databaseExitCode(stack);
    if (code !== 0) {
      await printReleaseQueryEvidence(
        stack.manifest.observabilityTraceDir
      ).catch((error: unknown) =>
        console.error(`release query evidence failed: ${String(error)}`)
      );
      await printReleasePairingEvidence(stack.manifest.databaseUrl).catch(
        (error: unknown) =>
          console.error(`release pairing evidence failed: ${String(error)}`)
      );
    }
    process.exitCode = code === 0 ? databaseCode : code;
  } finally {
    await server?.stop(true);
    await stack.stop();
    removeManifest(REPO_ROOT, options.instanceId);
    if (!options.keepData) removeScratch(stack.manifest.dataDir);
    removeReleaseArtifacts(
      artifacts,
      process.env['VERIFY_PROFILE'] === 'nightly'
    );
  }
}

await runReleaseJourneys();
