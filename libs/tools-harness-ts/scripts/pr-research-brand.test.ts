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
import { nonDocsErrors, readChangedFiles } from './verify-pr-preflight';

const root = join(import.meta.dir, '../../..');

const RESEARCH_FILE =
  'libs/game-puzzle-client-ts/docs/puzzle-packs/MARKET_RESEARCH.md';
const README_FILE = 'pkgs/ui-root-client-ts/README.md';
const SOURCE_FILE = 'pkgs/ui-root-client-ts/src/board/index.tsx';

function preflightStep(): {
  readonly command: string;
  readonly env: Readonly<Record<string, unknown>>;
} {
  const workflow: unknown = Bun.YAML.parse(
    readFileSync(join(root, '.github/workflows/verify-pr.yml'), 'utf8')
  );
  const steps = present(
    jsonArrayField(
      jsonRecordField(jsonRecordField(workflow, 'jobs'), 'verify-shards'),
      'steps'
    ),
    'verify-shards steps'
  );
  const step = steps.find(
    (entry) => jsonField(entry, 'name') === 'Run pull request preflight checks'
  );
  const command = jsonString(jsonField(step, 'run'));
  if (!command) throw new Error('missing PR preflight step');
  const env = jsonRecordField(step, 'env') ?? {};
  return { command, env };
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

// regression: research-brand-first-checked-during-release
// regression: pr-brand-check-excludes-package-readme
test('the PR gate sends every changed workspace path and deployment identity to the brand checker', async () => {
  const step = preflightStep();
  expect(step.command).toBe(
    'bun libs/tools-harness-ts/scripts/verify-pr-preflight.ts'
  );
  expect(step.env['PRODUCT_IDENTITY_JSON']).toBe(
    '${{ vars.PRODUCT_IDENTITY_JSON }}'
  );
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
    const received: {
      paths: readonly string[];
      identity: string | undefined;
    }[] = [];
    const changed = readChangedFiles(base, 'HEAD', cwd);
    await nonDocsErrors(
      changed.amtChanged,
      '{"example":true}',
      async (paths, identity) => {
        received.push({ paths, identity });
        return [];
      },
      cwd
    );
    expect(received).toEqual([
      {
        identity: '{"example":true}',
        paths: ['README.md', RESEARCH_FILE, README_FILE, SOURCE_FILE],
      },
    ]);
    const unchanged = readChangedFiles(base, base, cwd);
    expect(unchanged.amtChanged).toEqual([]);
  } finally {
    removeTree(cwd);
  }
});
