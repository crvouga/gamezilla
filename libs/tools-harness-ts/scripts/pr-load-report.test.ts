// @io-wall-ok
import { expect, test } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { dispatchRevisions, distribution } from './pr-load-report';

// regression: throughput-sweep-sampled-only-ninety
test('a requested 100-job burst refuses a history window of only 90 revisions', () => {
  const cache = join(import.meta.dirname, '../../../.cache');
  mkdirSync(cache, { recursive: true });
  const cwd = mkdtempSync(join(cache, 'pr-load-test-'));
  try {
    execFileSync('git', ['init', '--quiet'], { cwd });
    const commits = Array.from(
      { length: 90 },
      (_, index) =>
        `commit refs/remotes/origin/main\ncommitter Fixture <fixture@example.invalid> ${1000000000 + index} +0000\ndata 1\nx\n\n`
    );
    execFileSync('git', ['fast-import', '--quiet'], {
      cwd,
      input: commits.join(''),
    });
    const actual = spawnSync(
      process.execPath,
      [join(import.meta.dirname, 'pr-load-report.ts'), 'dispatch', '100'],
      { cwd, encoding: 'utf8' }
    );
    expect(actual.status).toBe(1);
    expect(actual.stderr).toContain(
      'Requested 100 distinct revisions; found 90'
    );
  } finally {
    removeTree(cwd, { whenLocked: 'leave' });
  }
});

test('revision windows are bounded and distinct', () => {
  const history = (_: readonly string[]) => 'a\nb\nc';
  expect(dispatchRevisions(3, 'HEAD', 0, history)).toEqual(['a', 'b', 'c']);
  expect(() => dispatchRevisions(4, 'HEAD', 0, history)).toThrow(
    'Requested 4 distinct revisions; found 3'
  );
  expect(() => dispatchRevisions(257, 'HEAD', 0, history)).toThrow(
    'Expected 1–256 matrix jobs'
  );
});

test('a distribution reports nearest-rank p95 and its sample count', () => {
  expect(distribution([5, 1, 3])).toEqual({ samples: 3, p95: 5 });
  expect(distribution([])).toEqual({ samples: 0, p95: null });
});
