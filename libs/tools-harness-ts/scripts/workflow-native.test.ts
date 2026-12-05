import { expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  specParallelism,
  testConcurrency,
} from '@pkgs/os-server-ts/test-concurrency';
import { jsonField, jsonRecordField } from './json-fields';
import { CI_RUNNER } from './package-hosts';
import { readYamlFixture, valueAt } from './yaml-fixture';

const ROOT = join(import.meta.dirname, '../../..');

// regression: github-verify-test-concurrency-oversubscription
// regression: github-spec-workers-ignore-concurrency
// regression: github-model-phase-concurrency-starvation
test('a two-core Verification runner never starts twenty concurrent test processes', () => {
  const workflow = readYamlFixture(
    join(ROOT, '.github/workflows/verify-full.yml')
  );
  const env = {
    VERIFY_TEST_CONCURRENCY: String(
      valueAt(workflow, 'env', 'VERIFY_TEST_CONCURRENCY')
    ),
  };
  expect(testConcurrency(env, 20)).toBe(1);
  expect(testConcurrency(env, 2)).toBe(1);
  expect(specParallelism(env)).toBe(1);
  expect(
    readFileSync(join(ROOT, 'libs/harness-ts/scripts/test-spec.ts'), 'utf8')
  ).toContain('specParallelism(process.env)');
  expect(valueAt(workflow, 'env', 'VERIFY_CONCURRENCY')).toEndWith("|| '1' }}");
  expect(
    valueAt(workflow, 'on', 'workflow_call', 'inputs', 'concurrency', 'default')
  ).toBe(1);
  expect(valueAt(workflow, 'env', 'MODEL_VERIFY_CONCURRENCY')).toBe(2);
  expect(valueAt(workflow, 'env', 'VERIFY_SOLVER_SLOTS')).toBe(1);
  expect(valueAt(workflow, 'env', 'JVM_GC_ARGS')).toContain('-Xmx2048m');
});

const EXPECTED_WORKFLOW_FILES = [
  'aw.json',
  'ci-budget-guard.yml',
  'ci-doctor.lock.yml',
  'ci-doctor.md',
  'ci-failure-issues.yml',
  'ci-watchdog.yml',
  'code-simplifier.lock.yml',
  'code-simplifier.md',
  'daily-report-dispatcher.lock.yml',
  'daily-report-dispatcher.md',
  'daily-report-worker.lock.yml',
  'daily-report-worker.md',
  'dependency-analyst.lock.yml',
  'dependency-analyst.md',
  'deploy.yml',
  'docs-updater.lock.yml',
  'docs-updater.md',
  'factory-dispatcher.lock.yml',
  'factory-dispatcher.md',
  'health.yml',
  'infra.yml',
  'issue-solver.lock.yml',
  'issue-solver.md',
  'issue-triage.lock.yml',
  'issue-triage.md',
  'linter-factory-dispatcher.lock.yml',
  'linter-factory-dispatcher.md',
  'linter-miner.lock.yml',
  'linter-miner.md',
  'linter-monster.lock.yml',
  'linter-monster.md',
  'linter-refiner.lock.yml',
  'linter-refiner.md',
  'merge-train.yml',
  'metrics-collector.lock.yml',
  'metrics-collector.md',
  'populate.yml',
  'pr-finisher.lock.yml',
  'pr-finisher.md',
  'pr-review.lock.yml',
  'pr-review.md',
  'release-notes.lock.yml',
  'release-notes.md',
  'repo-assist.lock.yml',
  'repo-assist.md',
  'security-review.lock.yml',
  'security-review.md',
  'verify-full.yml',
  'verify-nightly.yml',
  'verify-pr.yml',
];

// regression: ci-provider-native-ci-runner-routing
test('only GitHub Actions owns the Verify, Release, Infra and Health triggers', () => {
  expect(readdirSync(join(ROOT, '.github/workflows')).sort()).toEqual(
    EXPECTED_WORKFLOW_FILES
  );
  const allowedReusable = new Set(['./.github/workflows/verify-full.yml']);
  const runners: unknown[] = [];
  for (const file of readdirSync(join(ROOT, '.github/workflows')).filter(
    (entry) => /\.ya?ml$/.test(entry)
  )) {
    const workflow = readYamlFixture(join(ROOT, '.github/workflows', file));
    for (const job of Object.values(jsonRecordField(workflow, 'jobs') ?? {})) {
      const uses = jsonField(job, 'uses');
      if (uses !== undefined) {
        expect(allowedReusable.has(String(uses)), String(uses)).toBe(true);
        continue;
      }
      runners.push(jsonField(job, 'runs-on') ?? '');
    }
  }
  // regression: public-repository-self-hosted-runner
  expect(runners.length).toBeGreaterThan(0);
  for (const runner of runners) expect(runner).toBe(CI_RUNNER);
  expect(CI_RUNNER).toBe('ubuntu-24.04');
});

// regression: ci-provider-native-ci-missing-local-action
test('every native local action reference has a committed manifest, including nested actions', () => {
  const pending = readdirSync(join(ROOT, '.github/workflows'))
    .filter((file) => /\.ya?ml$/.test(file))
    .map((file) => join(ROOT, '.github/workflows', file));
  const visited = new Set<string>();
  for (const file of pending) {
    if (visited.has(file)) continue;
    visited.add(file);
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/uses: (\.\/[^\s]+)/g)) {
      const directory = present(match[1], 'match[1]');
      if (directory.startsWith('./.github/workflows/')) {
        expect(existsSync(join(ROOT, directory)), directory).toBe(true);
        continue;
      }
      expect(directory.startsWith('./.github/actions/')).toBe(true);
      const manifests = ['action.yml', 'action.yaml'].map((name) =>
        join(ROOT, directory, name)
      );
      const manifest = manifests.find((path) => existsSync(path));
      expect(manifest, directory).toBeDefined();
      if (manifest !== undefined) pending.push(manifest);
    }
  }
});
