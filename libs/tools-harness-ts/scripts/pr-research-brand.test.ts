import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  jsonArrayField,
  jsonField,
  jsonRecordField,
  jsonString,
} from './json-fields';

const root = join(import.meta.dir, '../../..');

const RESEARCH_FILE =
  'libs/game-puzzle-client-ts/docs/puzzle-packs/MARKET_RESEARCH.md';
const README_FILE = 'pkgs/ui-root-client-ts/README.md';
const SOURCE_FILE = 'pkgs/ui-root-client-ts/src/board/index.tsx';

function brandCheckCommand(): string {
  const workflow: unknown = Bun.YAML.parse(
    readFileSync(join(root, '.github/workflows/verify-pr.yml'), 'utf8')
  );
  const steps = present(
    jsonArrayField(
      jsonRecordField(jsonRecordField(workflow, 'jobs'), 'verify-end'),
      'steps'
    ),
    'verify-end steps'
  );
  const step = steps.find(
    (entry) =>
      jsonField(entry, 'name') === 'Check branding in changed workspace files'
  );
  const command = jsonString(jsonField(step, 'run'));
  if (!command) throw new Error('missing PR brand check');
  return command;
}

function gitIn(cwd: string) {
  return (...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args],
      { cwd, encoding: 'utf8' }
    ).trim();
}

function writeChangedFiles(cwd: string): void {
  mkdirSync(join(cwd, dirname(RESEARCH_FILE)), { recursive: true });
  writeFileSync(join(cwd, RESEARCH_FILE), '## Direction for Example');
  mkdirSync(join(cwd, dirname(SOURCE_FILE)), { recursive: true });
  writeFileSync(join(cwd, README_FILE), 'References on pull request #898');
  writeFileSync(join(cwd, SOURCE_FILE), 'export const name = "Example";');
  writeFileSync(join(cwd, 'README.md'), 'unrelated');
}

function writeFakeBun(cwd: string): void {
  writeFileSync(
    join(cwd, 'bun'),
    '#!/bin/sh\necho "$VERIFY_BRAND_IDENTITY_JSON"\nprintf "%s\\n" "$@"\n',
    { mode: 0o755 }
  );
}

function runBrandCheck(
  cwd: string,
  command: string,
  base: string,
  head: string
): string {
  return execFileSync('bash', ['-ec', command], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: cwd + ':' + process.env['PATH'],
      PRODUCT_IDENTITY_JSON: '{"example":true}',
      PR_BASE: base,
      PR_HEAD: head,
    },
  }).trim();
}

// regression: research-brand-first-checked-during-release
// regression: pr-brand-check-excludes-package-readme
test('the PR gate sends every changed workspace path and deployment identity to the brand checker', () => {
  const command = brandCheckCommand();
  const cache = join(root, '.cache');
  mkdirSync(cache, { recursive: true });
  const cwd = mkdtempSync(join(cache, 'pr-brand-'));
  const git = gitIn(cwd);
  try {
    git('init', '-q');
    git('commit', '-qm', 'base', '--allow-empty');
    const base = git('rev-parse', 'HEAD');
    writeChangedFiles(cwd);
    git('add', '.');
    git('commit', '-qm', 'add research');
    writeFakeBun(cwd);
    expect(runBrandCheck(cwd, command, base, 'HEAD').split('\n')).toEqual([
      '{"example":true}',
      'libs/tools-harness-ts/scripts/verify-brand-policy.ts',
      'README.md',
      RESEARCH_FILE,
      README_FILE,
      SOURCE_FILE,
    ]);
    expect(runBrandCheck(cwd, command, base, base)).toBe('');
  } finally {
    removeTree(cwd);
  }
});
