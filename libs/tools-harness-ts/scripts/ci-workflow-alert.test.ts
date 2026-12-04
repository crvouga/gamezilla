import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  arrayOf,
  checked,
  type GuardedType,
  isAny,
  isString,
  objectOf,
  optional,
  recordOf,
} from './checked-shape';
import { failureIssueTitle } from './ci-failure-issue';
import {
  formatWorkflowMarkdown,
  jobVerdicts,
  redJobs,
} from './ci-workflow-alert';

// regression: release-red-for-days-unnoticed
test('a failed, cancelled or unreported job makes the run red; a skipped one does not', () => {
  const verdicts = jobVerdicts({
    'deploy-dev': { result: 'failure' },
    'deploy-prd': { result: 'skipped' },
    verify: { result: 'success' },
    health: { result: 'cancelled' },
    lost: {},
  });
  expect(redJobs(verdicts).map((v) => v.job)).toEqual([
    'deploy-dev',
    'health',
    'lost',
  ]);
  expect(
    redJobs(jobVerdicts({ a: { result: 'success' }, b: { result: 'skipped' } }))
  ).toEqual([]);
});

test('the issue names the workflow and links the run and its red jobs', () => {
  expect(failureIssueTitle('Release')).toBe('Release is failing on main');
  const markdown = formatWorkflowMarkdown({
    workflow: 'Release',
    verdicts: jobVerdicts({ 'deploy-dev': { result: 'failure' } }),
    url: 'https://github.com/o/r/actions/runs/1',
    sha: 'abc',
  });
  expect(markdown).toContain('❌ Release');
  expect(markdown).toContain('https://github.com/o/r/actions/runs/1');
  expect(markdown).toContain('| `deploy-dev` | **failure** |');
  expect(markdown).toContain('Grafana');
});

function isNeeds(value: unknown): value is string | readonly string[] {
  return isString(value) || arrayOf(isString)(value);
}

const jobShape = objectOf({
  needs: optional(isNeeds),
  if: optional(isString),
  permissions: optional(recordOf(isString)),
  steps: optional(
    arrayOf(
      objectOf({
        name: optional(isString),
        run: optional(isString),
        uses: optional(isString),
        with: optional(recordOf(isAny)),
      })
    )
  ),
});

type Job = GuardedType<typeof jobShape>;

const workflowShape = objectOf({
  jobs: recordOf(jobShape),
});

function workflow(file: string): GuardedType<typeof workflowShape> {
  return checked(
    workflowShape,
    Bun.YAML.parse(readFileSync(join(ROOT, '.github/workflows', file), 'utf8')),
    file
  );
}

function runs(job: Job | undefined): string {
  return (job?.steps ?? []).map((step) => step.run ?? '').join('\n');
}

const ROOT = join(import.meta.dirname, '../../..');

// regression: release-red-for-days-unnoticed
test.each([
  ['health.yml', 'health-verdict', 'health'],
  ['verify-nightly.yml', 'verify-nightly-end', 'verify-nightly'],
])(
  '%s files its failure issue and records its result in Grafana after every job',
  (file, jobName, metricName) => {
    const { jobs } = workflow(file);
    const job = jobs[jobName];
    expect(job).toBeDefined();
    const needs = [job?.needs ?? []].flat();
    expect([...needs].sort()).toEqual(
      Object.keys(jobs)
        .filter((name) => name !== jobName && !OUTSIDE_VERDICT.has(name))
        .sort()
    );
    expect(job?.permissions?.['issues']).toBe('write');
    expect(job?.permissions?.['id-token']).toBe('write');
    expect(runs(job)).toMatch(
      /ci-workflow-alert\.ts|verify-nightly-verdict\.ts/
    );
    expect(runs(job)).toContain(
      `ci-workflow-result.ts --workflow ${metricName}`
    );
  }
);

const OUTSIDE_VERDICT = new Set(['health-cleanup']);

// regression: workflow-verdict-missing-secrets-cli
test.each([
  ['health.yml', 'health-verdict'],
  ['verify-nightly.yml', 'verify-nightly-end'],
])(
  '%s installs the secrets CLI before publishing its Grafana verdict',
  (file, name) => {
    const steps = workflow(file).jobs[name]?.steps ?? [];
    const publish = steps.findIndex((step) =>
      step.run?.includes('ci-workflow-result.ts')
    );
    expect(publish).toBeGreaterThan(0);
    const setup = steps
      .slice(0, publish)
      .find((step) => step.uses === './.github/actions/setup');
    const tools = setup?.with?.['tools'];
    expect(isString(tools) ? tools.split(/\s+/) : []).toContain('infisical');
  }
);
