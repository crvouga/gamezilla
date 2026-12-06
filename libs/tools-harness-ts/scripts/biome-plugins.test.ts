import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const PLUGINS_DIR = join(REPO_ROOT, 'libs/tools-harness-ts/biome-plugins');
const BIOME_BIN = join(REPO_ROOT, 'node_modules/.bin/biome');
const CACHE_DIR = join(import.meta.dirname, '../.cache');

function runBiomeWithPlugins(
  plugins: readonly unknown[],
  filename: string,
  source: string
): { status: number | null; output: string } {
  mkdirSync(CACHE_DIR, { recursive: true });
  const cwd = mkdtempSync(join(CACHE_DIR, 'biome-plugin-'));
  try {
    writeFileSync(
      join(cwd, 'biome.json'),
      JSON.stringify({
        root: true,
        linter: { rules: { recommended: false } },
        plugins,
      })
    );
    writeFileSync(join(cwd, filename), source);
    const run = spawnSync(BIOME_BIN, ['lint', '--config-path=.', filename], {
      cwd,
      encoding: 'utf8',
    });
    return { status: run.status, output: `${run.stdout}${run.stderr}` };
  } finally {
    removeTree(cwd);
  }
}

function diagnosedLines(
  pluginName: string,
  filename: string,
  source: string
): number[] {
  const pluginPath = join(PLUGINS_DIR, pluginName);
  const { output } = runBiomeWithPlugins(
    [{ path: pluginPath, includes: ['**/*'] }],
    filename,
    source
  );
  const escaped = filename.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`${escaped}:(\\d+):\\d+ plugin`, 'g');
  return [...output.matchAll(pattern)].map((match) => Number(match[1]));
}

test('every grit plugin in biome-plugins parses and compiles cleanly', () => {
  const plugins = readdirSync(PLUGINS_DIR)
    .filter((name) => name.endsWith('.grit'))
    .sort()
    .map((name) => ({
      path: join(PLUGINS_DIR, name),
      includes: ['**/*.tsx'],
    }));
  expect(plugins.length).toBeGreaterThan(50);
  const result = runBiomeWithPlugins(
    plugins,
    'clean.tsx',
    'export const okValue = 1;\n'
  );
  expect(result.status).toBe(0);
  expect(result.output).not.toContain('Error');
});

type PluginCase = {
  readonly name: string;
  readonly filename: string;
  readonly source: string;
  readonly expectedLines: readonly number[];
};

const PLUGIN_CASES: readonly PluginCase[] = [
  {
    name: 'no-zod-in-pkgs.grit',
    filename: 'index.ts',
    source: [
      "import { z } from 'zod';",
      "import zv4 from 'zod/v4';",
      "const dyn = import('zod');",
      "const cjs = require('zod/mini');",
      "import type { StandardSchemaV1 } from '@standard-schema/spec';",
    ].join('\n'),
    expectedLines: [1, 2, 3, 4],
  },
  {
    name: 'no-vitest.grit',
    filename: 'unit.test.ts',
    source: [
      "import { describe, expect } from 'vitest';",
      "import * as globals from '@jest/globals';",
      "const v = require('vitest');",
      "import { test } from 'bun:test';",
    ].join('\n'),
    expectedLines: [1, 2, 3],
  },
  {
    name: 'no-heavy-client-imports.grit',
    filename: 'client.ts',
    source: [
      "import { debounce } from 'lodash';",
      "import moment from 'moment/timezone';",
      "import $ from 'jquery';",
      "import { Subject } from 'rxjs';",
      "import debounceOne from 'lodash/debounce';",
    ].join('\n'),
    expectedLines: [1, 2, 3, 4],
  },
  {
    name: 'no-direct-pg-imports.grit',
    filename: 'db.ts',
    source: [
      "import { Pool } from 'pg';",
      "import 'pg';",
      "const dyn = import('pg');",
      "const cjs = require('pg');",
      "import type { Pg } from '@pkgs/sql-client-postgres-server-ts/pg-types';",
    ].join('\n'),
    expectedLines: [1, 2, 3, 4],
  },
  {
    name: 'no-bare-fs.grit',
    filename: 'fs-use.ts',
    source: [
      "import { readFileSync } from 'node:fs';",
      "const fsp = require('fs/promises');",
      "const a = Bun.file('x');",
      'const b = Bun.write;',
      "const g = new Glob('*');",
      "import type { ObjectStore } from '@pkgs/object-store';",
    ].join('\n'),
    expectedLines: [1, 2, 3, 4, 5],
  },
  {
    name: 'no-dst-raw-selectors.grit',
    filename: 'actions.ts',
    source: [
      "by.text('hi');",
      'by.nth(1);',
      "by.role('button');",
      "by.label('Email');",
      "by.id('ok');",
    ].join('\n'),
    expectedLines: [1, 2, 3, 4],
  },
  {
    name: 'no-dst-raw-driver-imports.grit',
    filename: 'journey.steps.ts',
    source: [
      "import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';",
      "import { mount } from '@pkgs/ui-testing-solid-dom';",
      "const wb = require('@pkgs/ui-testing-bun-webview-server-ts');",
      "import { openHarness } from '@libs/harness-ts';",
    ].join('\n'),
    expectedLines: [1, 2, 3],
  },
  {
    name: 'no-legacy-writes.grit',
    filename: 'write.ts',
    source: [
      "import { x } from '@pkgs/rules';",
      'const a = validatedWrite;',
      'const b = applyBatch;',
      "import { defineMutation } from '@pkgs/sync-engine-shared-ts';",
    ].join('\n'),
    expectedLines: [1, 2, 3],
  },
  {
    name: 'no-a11y-elements-hidden.grit',
    filename: 'a11y-hidden.tsx',
    source: [
      'export const A = () => <div id="a" accessibilityElementsHidden />;',
      'export const B = () => <View id="b" accessibilityElementsHidden={true}><span>x</span></View>;',
      'export const Ok = () => <div inert />;',
    ].join('\n'),
    expectedLines: [1, 2],
  },
  {
    name: 'no-a11y-important-for.grit',
    filename: 'a11y-important.tsx',
    source: [
      'export const A = () => <div id="a" importantForAccessibility="no" />;',
      'export const B = () => <View id="b" importantForAccessibility="yes"><span>x</span></View>;',
      'export const Ok = () => <div inert />;',
    ].join('\n'),
    expectedLines: [1, 2],
  },
  {
    name: 'no-inline-style-prop.grit',
    filename: 'inline-style.tsx',
    source: [
      'export const A = () => <Box id="1" sx={{ a: 1 }} />;',
      'export const B = () => <Scroll frameSx={{ a: 1 }}><span>x</span></Scroll>;',
      'export const C = () => <Field id="3" fieldSx={{ a: 1 }} />;',
      'export const D = () => <List id="4" contentContainerStyle={{ a: 1 }} />;',
      'export const E = () => <Grid id="5" columnWrapperStyle={{ a: 1 }} />;',
      'export const Ok = () => <div class="p-2" style={{ color: "red" }} />;',
    ].join('\n'),
    expectedLines: [1, 2, 3, 4, 5],
  },
  {
    name: 'no-world-objects.grit',
    filename: 'world-check.ts',
    source: [
      'export type FooWorld = { a: number };',
      'interface BarWorld { b: string }',
      'class GameWorld {}',
      'export function openAppWorld() {}',
      'export function okFn<World>(x: World) { return x; }',
    ].join('\n'),
    expectedLines: [1, 2, 3, 4],
  },
  {
    name: 'no-optional-io.grit',
    filename: 'io-check.ts',
    source: [
      'export function a(io?: Io) { return io; }',
      'export type Opts = { io?: RoomIo; req: Io };',
      'export function c(io = wallIo()) { return io; }',
      'export function ok(io: Io) { return io; }',
      'export const entryRoot = wallIo();',
    ].join('\n'),
    expectedLines: [1, 2, 3],
  },
];

for (const entry of PLUGIN_CASES) {
  test(`${entry.name} catches all banned forms and skips allowed forms`, () => {
    const lines = diagnosedLines(entry.name, entry.filename, entry.source);
    expect(lines).toEqual([...entry.expectedLines]);
  });
}
