#!/usr/bin/env bun
// @io-wall-ok filesystem process environment
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { resolveIdentityPlaceholders } from '@libs/product-identity-shared-ts/identity-placeholders';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { isJsonRecord, jsonRecordField } from './json-fields';
import {
  compatibilityDateProblem,
  readCompatibilityDate,
  readWorkerdSupportedDate,
} from './worker-compat-date';

const WORKER_GZIP_LIMIT_BYTES = 3 * 1024 * 1024;

const pkgDir = process.cwd();

const wranglerPkg = createRequire(join(pkgDir, 'package.json')).resolve(
  'wrangler/package.json'
);
const workerdMain = createRequire(wranglerPkg).resolve('workerd');
const configured = readCompatibilityDate(
  readFileSync(join(pkgDir, 'wrangler.toml'), 'utf8')
);
const supported = readWorkerdSupportedDate(readFileSync(workerdMain, 'utf8'));
if (configured === null || supported === null) {
  console.error(
    `worker bundle: could not read compatibility dates (wrangler.toml: ${configured}, ${workerdMain}: ${supported})`
  );
  process.exit(1);
}
const dateProblem = compatibilityDateProblem(configured, supported);
if (dateProblem !== null) {
  console.error(`worker bundle: ${dateProblem}`);
  process.exit(1);
}
const outDir = join(pkgDir, '.cache/worker-bundle');
removeTree(outDir);

function reportBundle(dir: string, name: string): boolean {
  const gzipBytes = gzipSync(readFileSync(join(dir, name))).byteLength;
  const kib = (gzipBytes / 1024).toFixed(0);
  const limitKib = (WORKER_GZIP_LIMIT_BYTES / 1024).toFixed(0);
  if (gzipBytes > WORKER_GZIP_LIMIT_BYTES) {
    console.error(
      `worker bundle: ${name} is ${kib} KiB gzip > ${limitKib} KiB`
    );
    return true;
  }
  process.stdout.write(
    `worker bundle: ${name} ${kib} KiB gzip (limit ${limitKib} KiB)\n`
  );
  return false;
}

function reRoot(path: unknown): unknown {
  if (typeof path !== 'string' || path.startsWith('/')) return path;
  return `../${path.replace(/^\.\//, '')}`;
}

const parsedToml: unknown = Bun.TOML.parse(
  readFileSync(join(pkgDir, 'wrangler.toml'), 'utf8')
);
if (!isJsonRecord(parsedToml))
  throw new TypeError('wrangler.toml must parse to a table');
const committed = resolveIdentityPlaceholders(parsedToml);
const assets = jsonRecordField(committed, 'assets');
const rendered = {
  ...committed,
  main: reRoot(committed['main']),
  ...(assets === undefined
    ? {}
    : { assets: { ...assets, directory: reRoot(assets['directory']) } }),
};
mkdirSync(join(pkgDir, '.cache'), { recursive: true });
const config = join(pkgDir, '.cache/worker-bundle.wrangler.json');
writeFileSync(config, JSON.stringify(rendered, null, 2));

const result = spawnSync(
  'wrangler',
  ['deploy', '--dry-run', '--config', config, '--outdir', outDir],
  {
    cwd: pkgDir,
    encoding: 'utf8',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  }
);
if (result.status !== 0) {
  process.stderr.write(result.stdout + result.stderr);
  console.error(`worker bundle: wrangler dry-run failed in ${pkgDir}`);
  process.exit(1);
}

const bundles = readdirSync(outDir).filter((name) => name.endsWith('.js'));
if (bundles.length === 0) {
  console.error(`worker bundle: wrangler wrote no .js to ${outDir}`);
  process.exit(1);
}

const failures = bundles.map((name) => reportBundle(outDir, name));
process.exit(failures.some((failed) => failed) ? 1 : 0);
