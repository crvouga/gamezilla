import { describe, expect, test } from 'bun:test';

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { isRecord } from './json-narrow';
import { activeProfile } from './verify-profile';

const WORKFLOW = join(
  import.meta.dirname,
  '../../../.github/workflows/verify-full.yml'
);

function alwaysConditions(workflow: string): readonly string[] {
  return [...workflow.matchAll(/^\s+if: (.+)$/gm)].map(
    (match) => match[1] ?? ''
  );
}

function loadWorkflow(file: string = WORKFLOW): unknown {
  return Bun.YAML.parse(readFileSync(file, 'utf8'));
}

function at(root: unknown, ...path: readonly string[]): unknown {
  let current = root;
  for (const key of path) {
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return current;
}

function recordAt(
  root: unknown,
  ...path: readonly string[]
): Readonly<Record<string, unknown>> {
  const value = at(root, ...path);
  if (!isRecord(value))
    throw new TypeError(`${path.join('.')} is not a mapping`);
  return value;
}

function listAt(root: unknown, ...path: readonly string[]): readonly unknown[] {
  const value = at(root, ...path);
  if (!Array.isArray(value))
    throw new TypeError(`${path.join('.')} is not a list`);
  return value;
}

function allSteps(workflow: unknown): readonly unknown[] {
  return Object.values(recordAt(workflow, 'jobs')).flatMap((job) =>
    listAt(job, 'steps')
  );
}

function usesPrefix(step: unknown, prefix: string): boolean {
  const uses = at(step, 'uses');
  return typeof uses === 'string' && uses.startsWith(prefix);
}

function runIncludes(step: unknown, script: string): boolean {
  const run = at(step, 'run');
  return typeof run === 'string' && run.includes(script);
}

function trimmedText(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : undefined;
}

function uploadName(step: unknown): unknown {
  return usesPrefix(step, 'actions/upload-artifact@')
    ? at(step, 'with', 'name')
    : undefined;
}

function nightlyOnly(step: unknown): boolean {
  return (
    at(step, 'if') ===
    "always() && !cancelled() && env.VERIFY_PROFILE == 'nightly'"
  );
}

function shardMatrixIsThePlanSchedule(): void {
  const workflow = loadWorkflow();
  expect(at(workflow, 'jobs', 'verify-start', 'outputs')).toEqual({
    'reuse-shared': '${{ steps.shared.outputs.reuse }}',
    shards: '${{ steps.plan.outputs.shards }}',
    consumers: '${{ steps.plan.outputs.consumers }}',
    single_runner: '${{ steps.plan.outputs.single_runner }}',
  });
  const planStep = listAt(workflow, 'jobs', 'verify-start', 'steps').find(
    (step) => at(step, 'id') === 'plan'
  );
  expect(at(planStep, 'run')).toContain('verify-plan.ts');
  expect(at(workflow, 'jobs', 'verify-shards', 'needs')).toEqual([
    'verify-start',
  ]);
  expect(at(workflow, 'jobs', 'verify-shards', 'if')).toBe(
    "needs.verify-start.outputs.single_runner != '+' && needs.verify-start.outputs.shards != '[]'"
  );
  expect(
    at(workflow, 'jobs', 'verify-shards', 'strategy', 'matrix', 'shard')
  ).toBe('${{ fromJSON(needs.verify-start.outputs.shards) }}');
  expect(at(workflow, 'jobs', 'verify-shards', 'name')).toBe(
    'verify:shards (${{ strategy.job-index }})'
  );
  expect(at(workflow, 'jobs', 'verify-shards', 'env', 'VERIFY_SHARD')).toBe(
    '${{ strategy.job-index }}'
  );
  expect(at(workflow, 'jobs', 'verify-shards', 'concurrency')).toEqual({
    group:
      "${{ inputs.deployment && 'verify-production-shard' || 'verify-full-shard' }}-${{ matrix.shard['-'] }}",
    queue: 'max',
  });
  expect(
    at(workflow, 'on', 'workflow_call', 'inputs', 'shards', 'default')
  ).toBe(64);
  expect(at(workflow, 'env', 'VERIFY_SHARDS')).toContain("'64'");
}

function noWorkflowNamesADepth(): void {
  for (const file of readdirSync(join(WORKFLOW, '..')))
    expect(readFileSync(join(WORKFLOW, '..', file), 'utf8')).not.toMatch(
      /QUINT_REPLAY_TRACES|PBT_NUM_RUNS|FC_SEED/
    );
  const workflow = loadWorkflow();
  expect(at(workflow, 'env', 'VERIFY_PROFILE')).toBe(
    "${{ inputs.profile || 'release' }}"
  );
  expect(
    at(workflow, 'on', 'workflow_call', 'inputs', 'profile', 'default')
  ).toBe('release');
  expect(Object.keys(recordAt(workflow, 'on'))).toEqual(['workflow_call']);
  expect(activeProfile({}).env).toEqual({});
}

function releaseUploadsAreTransferOnlyAndDeleted(): void {
  const workflow = loadWorkflow();
  const steps = allSteps(workflow);
  const uploads = steps.filter((step) => uploadName(step) !== undefined);
  expect(uploads.length).toBeGreaterThan(0);
  const releaseVerdict = uploads.filter(
    (upload) => uploadName(upload) === 'release-verdict'
  );
  expect(releaseVerdict.map((upload) => at(upload, 'if'))).toEqual([
    "always() && !cancelled() && steps.plan.outputs.single_runner == '+'",
    "always() && !cancelled() && env.VERIFY_CI_STAGE == 'release'",
  ]);
  for (const upload of uploads) {
    if (nightlyOnly(upload) || releaseVerdict.includes(upload)) continue;
    expect(uploadName(upload)).toMatch(/^verify-(plan|results|evidence)/);
  }
  for (const name of [
    'observability-traces-',
    'turbo-summary-',
    'verify-verdict',
    'verify-ci-details',
  ])
    expect(
      uploads
        .filter((upload) => String(uploadName(upload)).startsWith(name))
        .every(nightlyOnly)
    ).toBe(true);
}

function releaseCleanupAndDeadlineAreLastSteps(): void {
  const end = listAt(loadWorkflow(), 'jobs', 'verify-end', 'steps');
  expect(at(end.at(-1), 'name')).toBe(
    'Confirm completion within the workflow deadline'
  );
  const cleanup = present(end.at(-2), 'end.at(-2)');
  expect(at(cleanup, 'name')).toBe('Delete transfer artifacts');
  // regression: verify-rerun-missing-plan
  expect(at(cleanup, 'if')).toBe(
    "success() && env.VERIFY_CI_STAGE == 'release'"
  );
  expect(trimmedText(at(cleanup, 'run'))).toBe(
    'bun run libs/tools-harness-ts/scripts/ci-artifacts.ts delete verify-'
  );
}

function sharedVerificationInheritsCancellation(): void {
  expect(loadWorkflow()).not.toHaveProperty('concurrency');
}

function eachProfilePacksByItsDurations(): void {
  const workflow = loadWorkflow();
  const cacheSteps = allSteps(workflow).filter((step) =>
    usesPrefix(step, 'actions/cache/')
  );
  expect(cacheSteps).toHaveLength(2);
  const key =
    'verify-task-costs-v2-${{ env.VERIFY_PROFILE }}-${{ github.run_id }}-${{ github.run_attempt }}';
  for (const step of cacheSteps) expect(at(step, 'with', 'key')).toBe(key);
  expect(
    at(present(cacheSteps[0], 'cacheSteps[0]'), 'with', 'restore-keys')
  ).toBe('verify-task-costs-v2-${{ env.VERIFY_PROFILE }}-');
}

function publishAndVerdictSkipACancelledRun(): void {
  const holding = alwaysConditions(readFileSync(WORKFLOW, 'utf8')).filter(
    (condition) => condition.includes('always()')
  );
  expect(holding.length).toBeGreaterThan(0);
  expect(
    holding.every((condition) =>
      condition.startsWith('always() && !cancelled()')
    )
  ).toBe(true);
}

function expectPullRequestGate(workflow: unknown): void {
  const prWorkflow = loadWorkflow(join(WORKFLOW, '..', 'verify-pr.yml'));
  expect(Object.keys(recordAt(prWorkflow, 'jobs'))).toEqual([
    'verify-size',
    'verify-shards',
    'verify-end',
  ]);
  expect(Object.keys(recordAt(prWorkflow, 'on'))).toEqual(['pull_request']);
  expect(at(workflow, 'on', 'pull_request')).toBeUndefined();
  expect(at(prWorkflow, 'on', 'pull_request')).toEqual({
    branches: ['main'],
    types: ['opened', 'reopened', 'synchronize', 'ready_for_review'],
  });
  expect(Object.keys(recordAt(workflow, 'jobs'))).toEqual([
    'verify-start',
    'verify-shards',
    'verify-end',
  ]);
}

function expectVerifyEndGate(workflow: unknown): void {
  expect(at(workflow, 'jobs', 'verify-end', 'needs')).toEqual([
    'verify-start',
    'verify-shards',
  ]);
  // regression: release-verdict-without-plan
  expect(at(workflow, 'jobs', 'verify-end', 'if')).toBe(
    "always() && !cancelled() && needs.verify-start.outputs.single_runner != '+' && " +
      "(github.workflow != 'Release' || needs.verify-start.result == 'success' || needs.verify-start.outputs.shards != '')"
  );
  expect(
    at(workflow, 'jobs', 'verify-end', 'continue-on-error')
  ).toBeUndefined();
  expect(at(workflow, 'jobs', 'verify-start', 'if')).toBeUndefined();
  expect(at(workflow, 'jobs', 'verify-shards', 'strategy', 'fail-fast')).toBe(
    "${{ github.workflow == 'Release' }}"
  );
}

function expectConsumersBeforeVerdict(workflow: unknown): void {
  const prWorkflow = loadWorkflow(join(WORKFLOW, '..', 'verify-pr.yml'));
  const end = listAt(workflow, 'jobs', 'verify-end', 'steps');
  const consumers = end.findIndex((step) =>
    runIncludes(step, 'verify-consumers.ts')
  );
  const verdict = end.findIndex((step) =>
    runIncludes(step, 'verify-verdict.ts')
  );
  expect(consumers).toBeGreaterThan(-1);
  expect(at(end[consumers], 'if')).toContain("github.workflow != 'Release'");
  expect(at(end[consumers], 'if')).toContain(
    "needs.verify-start.result == 'success'"
  );
  const pr = present(
    listAt(prWorkflow, 'jobs', 'verify-shards', 'steps').find((step) =>
      runIncludes(step, 'turbo-ci-run.ts verify:ci')
    ),
    "prWorkflow.jobs['verify-shards'].steps.find(turbo-ci-run.ts verify:ci)"
  );
  expect(at(pr, 'if')).toBeUndefined();
  expect(at(pr, 'continue-on-error')).toBeUndefined();
  expect(at(prWorkflow, 'jobs', 'verify-end', 'if')).toBe(
    'always() && !cancelled()'
  );
  expect(verdict).toBeGreaterThan(consumers);
  expect(end[verdict]).toMatchObject({
    if: 'always() && !cancelled()',
    env: {
      START_RESULT: '${{ needs.verify-start.result }}',
      SHARD_RESULT: '${{ needs.verify-shards.result }}',
    },
  });
  expect(at(end[verdict], 'continue-on-error')).toBeUndefined();
}

function expectOnlyTransferStepsContinueOnError(workflow: unknown): void {
  const end = listAt(workflow, 'jobs', 'verify-end', 'steps');
  expect(
    end.filter(
      (candidate) =>
        at(candidate, 'continue-on-error') &&
        !/^(observability-traces|turbo-summary)-/.test(
          String(at(candidate, 'with', 'name') ?? '')
        )
    )
  ).toHaveLength(0);
}

function expectSingleMiseSetupAndNoStallSoftening(workflow: unknown): void {
  const shardSteps = listAt(workflow, 'jobs', 'verify-shards', 'steps');
  // regression: verify-repeated-mise-cache-stall
  expect(
    shardSteps.filter(
      (step) =>
        at(step, 'uses') === './.github/actions/setup' ||
        usesPrefix(step, 'jdx/mise-action@')
    )
  ).toHaveLength(1);
  expect(
    at(
      shardSteps.find((step) => at(step, 'name') === 'Transfer raw evidence'),
      'continue-on-error'
    )
  ).toBeUndefined();
  expect(
    at(
      shardSteps.find((step) => at(step, 'name') === 'verify'),
      'continue-on-error'
    )
  ).toBeUndefined();
}

function requiredGateIsTheFullVerdictOnEveryTrigger(): void {
  const workflow = loadWorkflow();
  expectPullRequestGate(workflow);
  expectVerifyEndGate(workflow);
  expectConsumersBeforeVerdict(workflow);
  expectOnlyTransferStepsContinueOnError(workflow);
  expectSingleMiseSetupAndNoStallSoftening(workflow);
}

describe('Verify workflow cancellation', () => {
  test(
    'the shard matrix is the plan schedule, and a shard is numbered by its place in it',
    shardMatrixIsThePlanSchedule
  );
  test(
    'no workflow names a depth: the profile decides, and only a caller can ask for nightly',
    noWorkflowNamesADepth
  );
  test('the release profile uploads only transfer artifacts and deletes them', () => {
    releaseUploadsAreTransferOnlyAndDeleted();
    releaseCleanupAndDeadlineAreLastSteps();
  });
  test(
    'shared verification inherits cancellation from the calling workflow',
    sharedVerificationInheritsCancellation
  );
  test(
    'each profile packs by its own measured durations',
    eachProfilePacksByItsDurations
  );
  // regression: verify-cancel-holds-concurrency
  test(
    'publish and the verdict skip a cancelled run',
    publishAndVerdictSkipACancelledRun
  );

  // regression: verify-evidence-masks-required-verdict
  test(
    'the required gate is the full verdict on every trigger, never publication',
    requiredGateIsTheFullVerdictOnEveryTrigger
  );
});
