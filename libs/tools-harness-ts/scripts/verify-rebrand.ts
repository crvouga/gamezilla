#!/usr/bin/env bun
// @io-wall-ok filesystem process environment
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { syntheticIdentity } from '@libs/product-brand-shared-ts/synthetic-identity';
import type { ProductIdentity } from '@libs/product-identity-shared-ts/product-identity';
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import type { ScannedFile } from './brand-policy';
import { oldBrandTraces } from './rebrand';

const ROOT = join(import.meta.dirname, '../../..');
const COPY_ROOT = { path: '' };
const PROBE_CONFIG = { json: '' };

const SUITES: readonly (readonly [string, readonly string[]])[] = [
  ['libs/product-identity-shared-ts', ['bun', 'test', 'tests/']],
  ['libs/product-brand-shared-ts', ['bun', 'test', 'tests/']],
  [
    'libs/tools-harness-ts',
    ['bun', 'test', 'scripts/brand-image-artifacts.test.ts'],
  ],
  ['libs/infra-shared-ts', ['bun', 'test', 'tests']],
  ['libs/infra-server-ts', ['bun', 'test', 'tests']],
  ['libs/observability-shared-ts', ['bun', 'test', 'tests']],
  ['libs/observability-server-ts', ['bun', 'test', 'tests']],
  ['libs/moderation-shared-ts', ['bun', 'test', 'tests']],
  ['libs/app-root-shared-ts', ['bun', 'test', 'tests']],
  ['libs/billing-shared-ts', ['bun', 'test', 'tests']],
  [
    'libs/app-root-client-ts',
    [
      'bun',
      'test',
      '--tsconfig-override',
      '../../tsconfig.json',
      '--conditions=browser',
      '--conditions=development',
      '--preload',
      '@pkgs/bun-test-solid-client-ts/preload',
      'tests',
    ],
  ],
];

function run(cwd: string, command: readonly string[], label: string): void {
  const result = spawnSync(command[0] ?? 'bun', command.slice(1), {
    cwd,
    env: {
      ...process.env,
      MISE_TRUSTED_CONFIG_PATHS: COPY_ROOT.path,
      TURBO_CACHE: 'local:rw',
      TURBO_TOKEN: '',
      TURBO_TEAM: '',
      PRODUCT_IDENTITY_JSON: PROBE_CONFIG.json,
      PRODUCT_IDENTITY_MODE: 'configured',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.status === 0) {
    process.stdout.write(`rebrand: ${label}: ok\n`);
    return;
  }
  console.error(
    `${result.stdout}\n${result.stderr}`
      .trim()
      .split('\n')
      .slice(-60)
      .join('\n')
  );
  throw new Error(`rebrand: ${label} failed (exit ${String(result.status)})`);
}

function listFiles(): string[] {
  const listed = spawnSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  if (listed.status !== 0) throw new Error(listed.stderr);
  return listed.stdout
    .split('\0')
    .filter((path) => path.length > 0 && existsSync(join(ROOT, path)));
}

function copyRepository(files: readonly string[], copy: string): void {
  for (const path of files) {
    const target = join(copy, path);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(ROOT, path), target, { verbatimSymlinks: true });
  }
  symlinkSync(join(ROOT, 'node_modules'), join(copy, 'node_modules'), 'dir');
  for (const tier of ['apps', 'libs', 'pkgs'])
    for (const entry of readdirSync(join(ROOT, tier))) {
      const modules = join(ROOT, tier, entry, 'node_modules');
      if (!existsSync(modules)) continue;
      cpSync(modules, join(copy, tier, entry, 'node_modules'), {
        recursive: true,
        verbatimSymlinks: true,
      });
    }
}

function scan(copy: string, files: readonly string[]): ScannedFile[] {
  return files.map((path) => {
    const full = join(copy, path);
    if (!existsSync(full) || !statSync(full).isFile())
      return { path, text: null };
    const bytes = readFileSync(full);
    return {
      path,
      text: bytes.subarray(0, 8192).includes(0) ? null : bytes.toString('utf8'),
    };
  });
}

function probeIdentity(identity: ProductIdentity): ProductIdentity {
  const tag = createHash('sha256')
    .update(identity.brand.name)
    .digest('hex')
    .slice(0, 8);
  return {
    ...identity,
    brand: {
      ...syntheticIdentity(identity).brand,
      name: `Probe ${tag}`,
      shortName: `P${tag}`,
      domain: `probe-${tag}.example`,
      securityContact: `mailto:security@probe-${tag}.example`,
    },
  };
}

const files = listFiles();
const copy = mkdtempSync(join(tmpdir(), 'rebrand-'));
COPY_ROOT.path = copy;
try {
  copyRepository(files, copy);
  const synthetic = probeIdentity(PRODUCT);
  PROBE_CONFIG.json = JSON.stringify(synthetic);
  process.stdout.write(
    `rebrand: ${PRODUCT.brand.domain} → ${synthetic.brand.domain} in ${copy}\n`
  );
  run(copy, ['git', 'init', '--quiet'], 'git init');
  run(copy, ['git', 'add', '--all'], 'git add');
  run(copy, ['bun', 'run', 'generate'], 'regenerate install-time outputs');
  run(
    copy,
    ['bun', 'run', 'libs/tools-harness-ts/scripts/generate-brand-artifacts.ts'],
    'regenerate brand artifacts'
  );
  run(
    copy,
    ['bun', 'run', 'libs/observability-server-ts/scripts/slo-generate.ts'],
    'regenerate SLO artifacts'
  );

  run(
    copy,
    [
      'bun',
      'run',
      'libs/secrets-server-ts/scripts/configured-command.ts',
      'bun',
      '--cwd',
      'libs/secrets-server-ts',
      '-e',
      'import { PRODUCT, parseProductIdentity } from "@libs/product-identity-shared-ts/product-identity"; const expected=parseProductIdentity(JSON.parse(process.env.PRODUCT_IDENTITY_JSON)); if(JSON.stringify(PRODUCT)!==JSON.stringify(expected)) throw new Error("configured identity did not reach child");',
    ],
    'configured command supplies identity before product imports'
  );

  const traces = oldBrandTraces(scan(copy, files), PRODUCT);
  if (traces.length > 0) {
    for (const trace of traces.slice(0, 50))
      console.error(
        `  ${trace.path}:${String(trace.line)}: still says "${trace.spelling}"`
      );
    throw new Error(
      `rebrand: ${String(traces.length)} place(s) kept the old brand by hand (libs/tools-harness-ts/scripts/brand-policy.ts)`
    );
  }
  process.stdout.write(
    'rebrand: no trace of the old brand outside the identity\n'
  );

  run(
    copy,
    ['bun', 'run', 'libs/tools-harness-ts/scripts/verify-brand-policy.ts'],
    'brand policy for the new brand'
  );
  for (const [dir, command] of SUITES)
    run(join(copy, dir), command, `${dir} tests`);
  run(
    join(copy, 'apps/product-client-ts'),
    ['bun', 'x', 'vite', 'build', '--logLevel', 'error'],
    'web client build'
  );
  run(
    copy,
    ['git', 'diff', '--exit-code'],
    'configuration-only rebrand leaves tracked files unchanged'
  );
  process.stdout.write(
    'rebrand: external configuration regenerates, verifies and builds without source changes\n'
  );
} finally {
  removeTree(copy);
}
