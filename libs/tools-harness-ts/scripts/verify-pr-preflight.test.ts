import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { KNOWN_BUGS_DIR } from '../goal/known-bugs';
import { changedRegressionErrors } from './changed-regressions';
import {
  findSkipCiDirective,
  isDocsOnly,
  parseChangedFiles,
  readRangeCommits,
  skipCiViolations,
} from './verify-pr-preflight';

describe('verify-pr-preflight', () => {
  test('parseChangedFiles separates deletions from added, modified, and type-changed files', () => {
    const raw =
      'A\0libs/a/new.ts\0M\0libs/b/mod.ts\0T\0libs/c/link\0D\0libs/d/old.ts\0';
    expect(parseChangedFiles(raw)).toEqual({
      allChanged: [
        'libs/a/new.ts',
        'libs/b/mod.ts',
        'libs/c/link',
        'libs/d/old.ts',
      ],
      amtChanged: ['libs/a/new.ts', 'libs/b/mod.ts', 'libs/c/link'],
    });
  });

  test('parseChangedFiles handles empty diff cleanly', () => {
    expect(parseChangedFiles('')).toEqual({
      allChanged: [],
      amtChanged: [],
    });
  });
});

describe('verify-pr-preflight skip-ci checks', () => {
  test('findSkipCiDirective detects bracketed skip directives and skip-checks trailers', () => {
    for (const token of [
      'skip ci',
      'ci skip',
      'no ci',
      'skip actions',
      'actions skip',
      'SKIP CI',
    ]) {
      const tag = `[${token}]`;
      expect(findSkipCiDirective(`chore: bump ${tag}`)).toBe(tag);
    }
    expect(findSkipCiDirective('body\nskip-checks: true\nmore')).toBe(
      'skip-checks: true'
    );
    expect(
      findSkipCiDirective('normal commit message without directives')
    ).toBe(null);
  });

  test('skipCiViolations rejects skip directives in PR title, body, and commit messages', () => {
    const errors = skipCiViolations({
      title: `feat: update [${'skip ci'}]`,
      body: 'Summary\n  skip-checks: true',
      commits: [
        { sha: 'abcdef123456', message: 'clean commit' },
        { sha: '123456abcdef', message: `fix: typo\n\n[${'no ci'}]` },
      ],
    });
    expect(errors).toEqual([
      `verify-pr-preflight: PR title contains CI-skip directive "[${'skip ci'}]"`,
      'verify-pr-preflight: PR body contains CI-skip directive "skip-checks: true"',
      `verify-pr-preflight: commit 123456a contains CI-skip directive "[${'no ci'}]"`,
    ]);
    expect(
      skipCiViolations({
        title: 'Clean PR title',
        body: 'Clean body',
        commits: [{ sha: 'abcdef123456', message: 'clean commit' }],
      })
    ).toEqual([]);
  });
});

describe('readRangeCommits', () => {
  test('reads commit hashes and full messages across base..head', () => {
    const dir = mkdtempSync(join(tmpdir(), 'preflight-commits-'));
    const git = (...args: readonly string[]) =>
      execFileSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
        { cwd: dir, encoding: 'utf8' }
      ).trim();
    try {
      git('init', '--quiet');
      writeFileSync(join(dir, 'a.txt'), '1');
      git('add', '.');
      git('commit', '--quiet', '-m', 'base');
      const base = git('rev-parse', 'HEAD');
      writeFileSync(join(dir, 'a.txt'), '2');
      git('add', '.');
      git('commit', '--quiet', '-m', `feat [${'ci skip'}]`, '-m', 'body line');
      const head = git('rev-parse', 'HEAD');
      const commits = readRangeCommits(base, head, dir);
      expect(commits).toHaveLength(1);
      expect(commits[0]?.sha).toBe(head);
      expect(commits[0]?.message).toContain(`[${'ci skip'}]`);
      expect(readRangeCommits(undefined, undefined, dir)).toEqual([]);
    } finally {
      removeTree(dir, { whenLocked: 'leave' });
    }
  });
});

test('the documentation shortcut requires a nonempty, exclusively root documentation diff', () => {
  expect(isDocsOnly(['README.md', 'SECURITY.md'])).toBe(true);
  expect(isDocsOnly([])).toBe(false);
  expect(isDocsOnly(['README.md', 'libs/a/code.ts'])).toBe(false);
  expect(isDocsOnly(['README.md\nSECURITY.md'])).toBe(false);
});

test('preflight checks deleted and rewritten regression tests and new registrations', () => {
  const root = mkdtempSync(join(tmpdir(), 'regression-check-'));
  const registration = join(KNOWN_BUGS_DIR, 'lost-move.json');
  const proof = 'move.test.ts';
  try {
    mkdirSync(join(root, KNOWN_BUGS_DIR), { recursive: true });
    writeFileSync(
      join(root, registration),
      JSON.stringify({ summary: 'Lost move', regressionTest: proof })
    );
    expect(changedRegressionErrors(root, ['other.test.ts'])).toEqual([]);
    expect(changedRegressionErrors(root, [proof]).join()).toContain(
      'test not found'
    );
    writeFileSync(join(root, proof), 'test("other", () => {});');
    expect(changedRegressionErrors(root, [registration]).join()).toContain(
      'does not contain marker'
    );
    expect(changedRegressionErrors(root, [proof]).join()).toContain(
      'does not contain marker'
    );
    writeFileSync(
      join(root, proof),
      '// regression: lost-move\ntest("move", () => {});'
    );
    expect(changedRegressionErrors(root, [proof])).toEqual([]);
  } finally {
    removeTree(root, { whenLocked: 'leave' });
  }
});
