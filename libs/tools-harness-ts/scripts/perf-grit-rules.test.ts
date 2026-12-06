import { describe, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const PLUGINS_DIR = join(REPO_ROOT, 'libs/tools-harness-ts/biome-plugins');
const BIOME_BIN = join(REPO_ROOT, 'node_modules/.bin/biome');

function lintWithPlugin(plugin: string, code: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'perf-grit-'));
  try {
    const configPath = join(dir, 'biome.json');
    const filePath = join(dir, 'sample.ts');
    writeFileSync(
      configPath,
      JSON.stringify({
        linter: { enabled: true, rules: { recommended: false } },
        plugins: [join(PLUGINS_DIR, plugin)],
      })
    );
    writeFileSync(filePath, code);
    const proc = Bun.spawnSync(
      [BIOME_BIN, 'lint', `--config-path=${configPath}`, filePath],
      { stdout: 'pipe', stderr: 'pipe' }
    );
    return `${proc.stdout.toString()}\n${proc.stderr.toString()}`;
  } finally {
    removeTree(dir, { whenLocked: 'leave' });
  }
}

describe('performance Biome Grit plugins', () => {
  test('no-fetch-in-transaction flags fetch inside .transaction() and allows outside', () => {
    const bad = lintWithPlugin(
      'no-fetch-in-transaction.grit',
      `async function f(db: any) { await db.transaction(async () => { await fetch('https://x'); }); }\n`
    );
    expect(bad).toContain(
      'Never call fetch() inside a database .transaction()'
    );

    const good = lintWithPlugin(
      'no-fetch-in-transaction.grit',
      `async function f(db: any) { const r = await fetch('https://x'); await db.transaction(async () => r.status); }\n`
    );
    expect(good).not.toContain('Never call fetch()');
  });

  test('no-json-roundtrip-clone flags JSON.parse(JSON.stringify(x)) and allows structuredClone', () => {
    const bad = lintWithPlugin(
      'no-json-roundtrip-clone.grit',
      `export const copy = (x: unknown) => JSON.parse(JSON.stringify(x));\n`
    );
    expect(bad).toContain('Avoid JSON.parse(JSON.stringify(...))');

    const good = lintWithPlugin(
      'no-json-roundtrip-clone.grit',
      `export const copy = (x: unknown) => structuredClone(x);\n`
    );
    expect(good).not.toContain('Avoid JSON.parse');
  });

  test('no-spread-acc-in-reduce flags spreading accumulator and allows inner item spreads', () => {
    const badObj = lintWithPlugin(
      'no-spread-acc-in-reduce.grit',
      `export const m = (xs: Record<string, number>[]) => xs.reduce((acc, x) => ({ ...acc, ...x }), {});\n`
    );
    expect(badObj).toContain('Do not spread the accumulator inside .reduce()');

    const badArr = lintWithPlugin(
      'no-spread-acc-in-reduce.grit',
      `export const m = (xs: number[]) => xs.reduce((acc, x) => [...acc, x], []);\n`
    );
    expect(badArr).toContain('Do not spread the accumulator inside .reduce()');

    const good = lintWithPlugin(
      'no-spread-acc-in-reduce.grit',
      `export const m = (xs: string[]) => xs.reduce((cases, name) => cases.flatMap((v) => [{ ...v, [name]: true }]), [{}]);\n`
    );
    expect(good).not.toContain('Do not spread the accumulator');
  });

  test('no-direct-profiles-by-ids-sub flags direct subscriptions and allows other queries', () => {
    const bad = lintWithPlugin(
      'no-direct-profiles-by-ids-sub.grit',
      `export const s = (e: any) => e.subscribeQuery('profilesByIds', { ids: ['a'] });\n`
    );
    expect(bad).toContain('useSyncedProfiles()');

    const good = lintWithPlugin(
      'no-direct-profiles-by-ids-sub.grit',
      `export const s = (e: any) => e.subscribeQuery('mySpaces', {});\n`
    );
    expect(good).not.toContain('useSyncedProfiles()');
  });
});
