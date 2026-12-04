#!/usr/bin/env bun
// @io-wall-ok filesystem process environment
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

const REPO_ROOT = join(import.meta.dirname, '../../..');
const SCRATCH_REL = '.cache/ci-i18n';
const SCRATCH_CONFIG_REL = `${SCRATCH_REL}/lingui.config.ts`;
function run(cmd: string, args: string[]): void {
  const result = spawnSync(cmd, args, {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    env: process.env,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

export function linguiCommand(
  bun: string,
  linguiDist: string,
  subcommand: 'extract' | 'compile',
  args: readonly string[]
): { readonly cmd: string; readonly args: readonly string[] } {
  return {
    cmd: bun,
    args: [join(linguiDist, `lingui-${subcommand}.js`), ...args],
  };
}

function linguiDist(): string {
  return dirname(Bun.resolveSync('@lingui/cli', REPO_ROOT));
}

function runLingui(subcommand: 'extract' | 'compile', args: string[]): void {
  const command = linguiCommand(
    process.execPath,
    linguiDist(),
    subcommand,
    args
  );
  run(command.cmd, [...command.args]);
}

export const BABEL_CONFIG_RELS = [
  'apps/product-client-ts/vite.config.mts',
  'pkgs/bun-test-solid-client-ts/src/babel.config.cjs',
] as const;

function assertDescriptorFieldsKept(): void {
  for (const rel of BABEL_CONFIG_RELS) {
    const text = readFileSync(join(REPO_ROOT, rel), 'utf8');
    if (text.includes("descriptorFields: 'all'")) continue;
    console.error(
      `[ci:i18n] ${rel} must pass descriptorFields: 'all' to ` +
        `@lingui/babel-plugin-lingui-macro. Production otherwise strips ` +
        `source text and missing catalog keys render hashed ids.`
    );
    process.exit(1);
  }
}

export function scratchConfigSource(repoRoot: string): string {
  return [
    "import base from '../../lingui.config';",
    '',
    'export default {',
    '  ...base,',
    `  rootDir: ${JSON.stringify(repoRoot)},`,
    '  catalogs: base.catalogs?.map((catalog) => ({',
    '    ...catalog,',
    `    path: '<rootDir>/${SCRATCH_REL}/{locale}/messages',`,
    '  })),',
    '};',
    '',
  ].join('\n');
}

function writeScratchConfig(): void {
  const scratch = join(REPO_ROOT, SCRATCH_REL);
  removeTree(scratch);
  mkdirSync(join(scratch, 'en'), { recursive: true });
  writeFileSync(
    join(REPO_ROOT, SCRATCH_CONFIG_REL),
    scratchConfigSource(REPO_ROOT)
  );
}

function assertCatalogCompiles(): void {
  writeScratchConfig();
  const config = ['--config', SCRATCH_CONFIG_REL];
  runLingui('extract', ['--clean', '--overwrite', '--workers', '1', ...config]);
  runLingui('compile', ['--typescript', '--strict', ...config]);
  printLine('[ci:i18n] catalog extracts from source macros and compiles');
}

if (import.meta.main) {
  assertDescriptorFieldsKept();
  assertCatalogCompiles();
}
