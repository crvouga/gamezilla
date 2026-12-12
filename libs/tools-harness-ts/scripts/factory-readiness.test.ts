import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PR_TASKS } from './ci-stage';
import {
  FACTORY_SCOPE_LITERALS,
  GOVERNANCE_FILE_CAP,
  NIGHTLY_CEILING_SECONDS,
  PR_DEADLINE_SECONDS,
  RELEASE_CEILING_SECONDS,
} from './factory-limits';
import { repositoryReadinessViolations } from './factory-readiness';
import { governanceInvariantViolations } from './governance-violations';
import { MAIN_VERIFY_TASKS } from './turbo-ci-catalog';
import {
  catalogStageViolations,
  verificationStage,
} from './verification-stage';
import { NIGHTLY_SUITES } from './verify-profile';
import { runBodies } from './workflow-run-bodies';

const ROOT = join(import.meta.dirname, '../../..');

test('every catalog and nightly task has a pr, release, or nightly stage', () => {
  const nightly = Object.values(NIGHTLY_SUITES).flatMap((suite) => [
    ...suite.tasks,
  ]);
  const costs = { '@apps/product-ts#test': 132, lint: 50 };
  expect(
    catalogStageViolations({
      tasks: [...MAIN_VERIFY_TASKS, ...nightly],
      prTasks: PR_TASKS,
      costs,
    })
  ).toEqual([]);
  expect(verificationStage('lint', { prTasks: PR_TASKS, costs })).toBe('pr');
  expect(
    verificationStage('@apps/product-ts#test', { prTasks: PR_TASKS, costs })
  ).toBe('nightly');
  expect(
    verificationStage('@apps/product-ts#test', {
      prTasks: PR_TASKS,
      costs: { '@apps/product-ts#test': 60 },
    })
  ).toBe('pr');
  expect(
    verificationStage('@libs/tools-harness-ts#verify:secrets', {
      prTasks: PR_TASKS,
      costs,
    })
  ).toBe('release');
  expect(
    verificationStage('@libs/runtime-server-ts#verify:schema-evolution', {
      prTasks: PR_TASKS,
      costs,
    })
  ).toBe('release');
  expect(
    verificationStage('@apps/product-ts#test:spec:0', {
      prTasks: PR_TASKS,
      costs,
    })
  ).toBe('nightly');
  expect(PR_DEADLINE_SECONDS).toBe(120);
  expect(RELEASE_CEILING_SECONDS).toBe(600);
  expect(NIGHTLY_CEILING_SECONDS).toBe(3600);
  expect(GOVERNANCE_FILE_CAP).toBe(40);
});

test('verify:end exit 0 fails even when the command remains in a comment', () => {
  const violations = governanceInvariantViolations({
    '.github/workflows/verify-pr.yml':
      'on:\n  pull_request:\njobs:\n  verify:\n    steps:\n      - run: exit 0\n# turbo-ci-run.ts verify:ci\n',
  });
  expect(violations.join('\n')).toContain('turbo-ci-run.ts verify:ci');
});

test('a verify workflow that keeps the command and the deadline passes', () => {
  const text = readFileSync(
    join(ROOT, '.github/workflows/verify-pr.yml'),
    'utf8'
  );
  expect(
    runBodies(text).some((body) => body.includes('turbo-ci-run.ts verify:ci'))
  ).toBe(true);
  expect(
    governanceInvariantViolations({ '.github/workflows/verify-pr.yml': text })
  ).toEqual([]);
});

test('the repository on disk satisfies the readiness invariants', () => {
  expect(repositoryReadinessViolations(ROOT)).toEqual([]);
});

test('the factory-scope script carries the invariant literals and no bot exemption', () => {
  const text = readFileSync(
    join(ROOT, '.github/workflows/factory-scope.yml'),
    'utf8'
  );
  for (const literal of FACTORY_SCOPE_LITERALS) expect(text).toContain(literal);
  expect(text).not.toContain('isBotAuthor');
  expect(text).not.toContain('[bot]');
});
