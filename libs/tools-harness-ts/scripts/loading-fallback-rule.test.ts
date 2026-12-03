import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const PLUGIN = join(
  REPO_ROOT,
  'libs/tools-harness-ts/biome-plugins/no-undelayed-loading-fallback.grit'
);

function diagnosedLines(source: string): number[] {
  const cache = join(import.meta.dirname, '../.cache');
  mkdirSync(cache, { recursive: true });
  const cwd = mkdtempSync(join(cache, 'loading-fallback-'));
  try {
    writeFileSync(
      join(cwd, 'biome.json'),
      JSON.stringify({
        root: true,
        linter: { rules: { recommended: false } },
        plugins: [{ path: PLUGIN, includes: ['**/*.tsx'] }],
      })
    );
    writeFileSync(join(cwd, 'screen.tsx'), source);
    const run = spawnSync(
      join(REPO_ROOT, 'node_modules/.bin/biome'),
      ['lint', '--config-path=.', 'screen.tsx'],
      { cwd, encoding: 'utf8' }
    );
    return [
      ...`${run.stdout}${run.stderr}`.matchAll(/screen\.tsx:(\d+):\d+ plugin/g),
    ].map((match) => Number(match[1]));
  } finally {
    removeTree(cwd);
  }
}

test('a Loading fallback is nothing or a delayed loading state, never anything painted at once', () => {
  const lines = diagnosedLines(
    [
      'export const A = () => <Loading fallback={null}>{x}</Loading>;',
      'export const B = () => <Loading fallback={<LoadingState />}>{x}</Loading>;',
      'export const C = () => <Loading fallback={<BootLoadingShell />}>{x}</Loading>;',
      'export const D = () => <Loading fallback={<p>Loading</p>}>{x}</Loading>;',
      'export const E = () => <Loading fallback={<Spinner />}>{x}</Loading>;',
    ].join('\n')
  );
  expect(lines).toEqual([4, 5]);
});
