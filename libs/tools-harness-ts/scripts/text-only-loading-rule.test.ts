import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const PLUGIN = join(
  REPO_ROOT,
  'libs/tools-harness-ts/biome-plugins/no-text-only-loading.grit'
);

function diagnosedLines(source: string): number[] {
  const cache = join(import.meta.dirname, '../.cache');
  mkdirSync(cache, { recursive: true });
  const cwd = mkdtempSync(join(cache, 'text-only-loading-'));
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

// regression: success-and-loading-states-bypass-state-components
test('a wait is never a line of caption text', () => {
  const lines = diagnosedLines(
    [
      'export const A = () => <P role="status" variant="caption">{t`Loading requested puzzles…`}</P>;',
      'export const B = () => <Text>Saving…</Text>;',
      'export const C = () => <LoadingState caption={t`Loading requested puzzles…`} />;',
      'export const D = () => <P>{t`Working offline`}</P>;',
      'export const E = () => <P>{t`Loading the board is slow on this phone.`}</P>;',
      'export const F = () => <P>{`Sending…`}</P>;',
    ].join('\n')
  );
  expect(lines).toEqual([1, 2, 6]);
});
