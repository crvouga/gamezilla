import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  NIGHTLY_COVERAGE_JOBS,
  NIGHTLY_VISUAL_JOBS,
} from './verify-nightly-verdict';
import { NIGHTLY_JOB_MINUTES, NIGHTLY_SUITES } from './verify-profile';
import { ROOT, workflow } from './verify-workflow-fixture';

const nightly = workflow('verify-nightly.yml');

type SuiteShape = { readonly shards: number; readonly deadlineSeconds: number };

function expectSuiteJob(suite: string, config: SuiteShape): void {
  const job = present(
    nightly.jobs[`verify-nightly-${suite}`],
    'nightly.jobs[`verify-nightly-${suite}`]'
  );
  const run = present(
    present(job.steps, 'job.steps').find(
      (step) => step.name === `verify-nightly:${suite}`
    ),
    'job.steps!.find( (step) => step.name === `verify-nightly:${suite}` )'
  );
  expect(run.run).toContain(
    `libs/tools-harness-ts/scripts/turbo-ci-run.ts verify-nightly:${suite}`
  );
  expect(Number(run['timeout-minutes']) * 60).toBeGreaterThan(
    config.deadlineSeconds
  );
  expect(
    present(job['timeout-minutes'], "job['timeout-minutes']") * 60
  ).toBeGreaterThan(Number(run['timeout-minutes']) * 60);
  const upload = present(
    present(job.steps, 'job.steps').find((step) =>
      step.uses?.startsWith('actions/upload-artifact@')
    ),
    "job.steps!.find((step) => step.uses?.startsWith('actions/upload-artifact@') )"
  );
  expect(upload.if).toBe('always() && !cancelled()');
  expect(upload.with?.['name']).toBe(
    config.shards > 1
      ? `verify-nightly-${suite}-\${{ github.run_id }}-\${{ matrix.shard }}`
      : `verify-nightly-${suite}-\${{ github.run_id }}`
  );
  expect(
    present(job.steps, 'job.steps').some((step) => 'continue-on-error' in step)
  ).toBe(false);
}

describe('Verify Nightly triggers', () => {
  test('runs every night on main and by hand, and never on a pull request', () => {
    expect(Object.keys(nightly.on).sort()).toEqual([
      'schedule',
      'workflow_dispatch',
    ]);
    expect(nightly.on['schedule']).toEqual([{ cron: '23 10 * * *' }]);
    expect(nightly.env['VERIFY_PROFILE']).toBe('nightly');
    expect(nightly.concurrency['cancel-in-progress']).toBe(
      "${{ github.event_name == 'workflow_dispatch' && inputs.group != '' && inputs.group != 'all' }}"
    );
    expect(nightly.env['SECRETS_ENV']).toBe('dev');
    const text = readFileSync(
      join(ROOT, '.github/workflows/verify-nightly.yml'),
      'utf8'
    );
    expect(text).not.toMatch(/environment: production|deploy:local/);
    expect(nightly.permissions).toEqual({ contents: 'read' });
  });

  test('passes the remote cache credential to the reusable gate', () => {
    expect(nightly.jobs['verify-nightly-gate']).toMatchObject({
      secrets: { TURBO_TOKEN: '${{ secrets.TURBO_TOKEN }}' },
    });
    expect(workflow('verify-full.yml').on['workflow_call']).toMatchObject({
      secrets: { TURBO_TOKEN: { required: true } },
    });
  });

  test('the gate group is the Verify PR jobs at nightly depth', () => {
    expect(nightly.jobs['verify-nightly-gate']).toMatchObject({
      uses: './.github/workflows/verify-full.yml',
      with: { profile: 'nightly' },
    });
  });
});

describe('Verify Nightly budgets', () => {
  test('no nightly job or step outlives the nightly time limit', () => {
    for (const [id, job] of Object.entries(nightly.jobs)) {
      if (job.uses !== undefined) continue;
      expect(job['timeout-minutes'], id).toBeLessThanOrEqual(
        NIGHTLY_JOB_MINUTES
      );
      for (const step of job.steps ?? [])
        if (typeof step['timeout-minutes'] === 'number')
          expect(step['timeout-minutes'], step.name).toBeLessThan(
            present(job['timeout-minutes'], "job['timeout-minutes']")
          );
    }
  });

  test('all suites share the timestamp read at Nightly admission', () => {
    for (const [id, job] of Object.entries(nightly.jobs)) {
      if (id === 'verify-nightly-admission') continue;
      expect([job.needs].flat(), id).toContain('verify-nightly-admission');
      const source = '${{ needs.verify-nightly-admission.outputs.created_at }}';
      if (job.uses) expect(job.with?.['created-at'], id).toBe(source);
      else expect(job.steps?.[0]?.env?.['SHARED_CREATED_AT'], id).toBe(source);
    }
  });
});

describe('Verify Nightly suite jobs', () => {
  test('only the declared suites and diagnostics run after shared admission', () => {
    const groups = [
      'gate',
      ...Object.keys(NIGHTLY_SUITES),
      'storybook',
      'pr-load',
      'admission',
      'end',
    ];
    const jobIds = new Set([
      ...groups.map((group) => `verify-nightly-${group}`),
      ...NIGHTLY_VISUAL_JOBS,
      ...NIGHTLY_COVERAGE_JOBS,
    ]);
    expect(Object.keys(nightly.jobs).sort()).toEqual([...jobIds].sort());
    for (const [suite, config] of Object.entries(NIGHTLY_SUITES))
      expectSuiteJob(suite, config);
  });
});

test('long coverage and visual shards start before short follow-up work', () => {
  const shards = (id: string) =>
    nightly.jobs['verify-nightly-' + id]?.strategy?.matrix?.shard;
  expect(shards('coverage')).toEqual([2]);
  expect(shards('coverage-after-browser')).toEqual([1]);
  expect(shards('visual-after-browser-single')).toEqual([2]);
  expect(shards('visual-after-random')).toEqual([6]);
  const end = nightly.jobs['verify-nightly-end'];
  for (const id of [...NIGHTLY_COVERAGE_JOBS, ...NIGHTLY_VISUAL_JOBS])
    expect(end?.needs).toContain(id);
});
