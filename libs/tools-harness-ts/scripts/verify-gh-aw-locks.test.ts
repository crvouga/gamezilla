import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { verifyGhAwPair, verifyWorkflowDirectoryPairs } from './gh-aw-locks';

const WORKFLOWS = join(import.meta.dirname, '../../..', '.github/workflows');

test('every committed gh-aw markdown source matches its compiled lockfile', () => {
  const entries = readdirSync(WORKFLOWS).sort();
  expect(verifyWorkflowDirectoryPairs(entries)).toEqual([]);
  const names = entries
    .filter((entry) => entry.endsWith('.md'))
    .map((entry) => entry.slice(0, -3));
  expect(names).toEqual([
    'ci-doctor',
    'code-simplifier',
    'daily-report-dispatcher',
    'daily-report-worker',
    'dependency-analyst',
    'docs-updater',
    'factory-dispatcher',
    'issue-solver',
    'issue-triage',
    'linter-factory-dispatcher',
    'linter-miner',
    'linter-monster',
    'linter-refiner',
    'metrics-collector',
    'pr-finisher',
    'pr-review',
    'release-notes',
    'repo-assist',
    'security-review',
  ]);
  for (const name of names) {
    expect(
      verifyGhAwPair({
        name,
        markdown: readFileSync(join(WORKFLOWS, `${name}.md`), 'utf8'),
        lockYaml: readFileSync(join(WORKFLOWS, `${name}.lock.yml`), 'utf8'),
      })
    ).toEqual([]);
  }
});

test('tampered markdown body or stale frontmatter hash is rejected', () => {
  const markdown = readFileSync(join(WORKFLOWS, 'issue-solver.md'), 'utf8');
  const lockYaml = readFileSync(
    join(WORKFLOWS, 'issue-solver.lock.yml'),
    'utf8'
  );
  const bodyErrors = verifyGhAwPair({
    name: 'issue-solver',
    markdown: `${markdown}\nInjected instruction\n`,
    lockYaml,
  });
  expect(bodyErrors.some((e) => e.includes('markdown body hash'))).toBe(true);

  const hashErrors = verifyGhAwPair({
    name: 'issue-solver',
    markdown,
    lockYaml,
    computedFrontmatterHash: '0'.repeat(64),
  });
  expect(hashErrors.some((e) => e.includes('frontmatter hash'))).toBe(true);

  const orphanErrors = verifyWorkflowDirectoryPairs([
    'issue-solver.md',
    'stale.lock.yml',
  ]);
  expect(orphanErrors).toEqual([
    'issue-solver.md: missing compiled issue-solver.lock.yml',
    'stale.lock.yml: missing source stale.md',
  ]);
});
