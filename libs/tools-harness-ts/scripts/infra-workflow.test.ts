import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  isJsonRecord,
  optionalOf,
  requireRecord,
  requireStringArray,
} from './checked-json';
import { needsOf, stepsIn, type WorkflowStep } from './workflow-shape';

const WORKFLOWS = join(import.meta.dirname, '../../../.github/workflows');

type Job = {
  readonly needs?: readonly string[] | undefined;
  readonly steps: readonly WorkflowStep[];
};
type Workflow = {
  readonly on: {
    readonly push?:
      | { readonly paths?: readonly string[] | undefined }
      | undefined;
    readonly workflow_dispatch?: unknown;
  };
  readonly jobs: Readonly<Record<string, Job>>;
};

function onOf(value: unknown): Workflow['on'] {
  if (!isJsonRecord(value)) return {};
  return {
    push: optionalOf(value['push'], (push) => ({
      paths: optionalOf(
        requireRecord(push, 'workflow push')['paths'],
        (paths) => requireStringArray(paths, 'workflow push paths')
      ),
    })),
    workflow_dispatch: value['workflow_dispatch'],
  };
}

function jobOf(value: unknown, name: string): Job {
  const job = requireRecord(value, `job ${name}`);
  return {
    needs: optionalOf(job['needs'], (needs) => needsOf(needs, `${name} needs`)),
    steps: stepsIn(job, name),
  };
}

function workflowOf(source: string): Workflow {
  const root = requireRecord(Bun.YAML.parse(source), 'workflow');
  const jobs = requireRecord(root['jobs'], 'workflow jobs');
  return {
    on: onOf(root['on']),
    jobs: Object.fromEntries(
      Object.entries(jobs).map(([name, job]) => [name, jobOf(job, name)])
    ),
  };
}

function read(file: string): { source: string; workflow: Workflow } {
  const source = readFileSync(join(WORKFLOWS, file), 'utf8');
  return { source, workflow: workflowOf(source) };
}

function taskInputs(turbo: unknown, task: string): readonly string[] {
  const tasks: unknown = Reflect.get(Object(turbo), 'tasks');
  const entry: unknown = Reflect.get(Object(tasks), task);
  const inputs: unknown = Reflect.get(Object(entry), 'inputs');
  return Array.isArray(inputs)
    ? inputs.filter((input): input is string => typeof input === 'string')
    : [];
}

const TOFU_TASK = /#(apply|plan|drift|unlock):|scripts\/tofu\.ts/;

test('OpenTofu applies when the stacks, the plan policy or the sources of the generated alert rules change, or on dispatch', () => {
  const { workflow } = read('infra.yml');
  expect(workflow.on.push?.paths).toEqual([
    'libs/infra-shared-ts/tofu/**',
    'libs/infra-shared-ts/policy/**',
    'libs/infra-shared-ts/src/legacy-infisical-state.ts',
    'libs/infra-server-ts/scripts/legacy-infisical-state.ts',
    'libs/infra-server-ts/scripts/tofu.ts',
    'libs/observability-server-ts/src/**',
    'libs/observability-server-ts/scripts/**',
    'libs/observability-server-ts/package.json',
    'libs/product-identity/product-identity.json',
    'pkgs/openslo-shared-ts/src/**',
    'specs/**/*.openslo.yaml',
    '.github/workflows/infra.yml',
  ]);
  expect(workflow.on.workflow_dispatch).toBeDefined();
});

// regression: infra-not-applied-after-alert-source-change
test('OpenTofu applies when any input of the generated alert rules changes', () => {
  const { workflow } = read('infra.yml');
  const turbo: unknown = JSON.parse(
    readFileSync(
      join(import.meta.dirname, '../../observability-server-ts/turbo.json'),
      'utf8'
    )
  );
  const generatorInputs = taskInputs(turbo, 'generate:slo').map((input) =>
    input.startsWith('$TURBO_ROOT$/')
      ? input.slice('$TURBO_ROOT$/'.length)
      : `libs/observability-server-ts/${input}`
  );
  expect(generatorInputs.length).toBeGreaterThan(0);
  const paths = workflow.on.push?.paths ?? [];
  for (const input of generatorInputs) {
    const covered = paths.some(
      (path) =>
        path === input ||
        (path.endsWith('/**') && input.startsWith(path.slice(0, -2)))
    );
    expect(covered, input).toBe(true);
  }
});

test('production applies its foundation, then its edge', () => {
  const { workflow } = read('infra.yml');
  const production = workflow.jobs['infra-production'];
  expect(production?.needs).toEqual(['infra-repository-policy', 'infra-fleet']);
  const order = (production?.steps ?? []).flatMap((step) => {
    const task = /#(apply:foundation|apply:edge)\b/.exec(step.run ?? '')?.[1];
    return task === undefined ? [] : [task];
  });
  expect(order).toEqual(['apply:foundation', 'apply:edge']);
});

test('only the Infra and Health workflows run OpenTofu', () => {
  for (const file of readdirSync(WORKFLOWS).filter((entry) =>
    /\.ya?ml$/.test(entry)
  )) {
    const { workflow } = read(file);
    const runsTofu = Object.values(workflow.jobs).some((job) =>
      job.steps.some((step) => TOFU_TASK.test(step.run ?? ''))
    );
    expect(runsTofu, file).toBe(file === 'infra.yml' || file === 'health.yml');
  }
});

// regression: pr-infra-plan-reads-fixture-state-bucket
test('every OpenTofu job runs with the configured product identity', () => {
  const { workflow } = read('infra.yml');
  let checked = 0;
  for (const [name, job] of Object.entries(workflow.jobs)) {
    if (!job.steps.some((step) => TOFU_TASK.test(step.run ?? ''))) continue;
    checked += 1;
    const setup = job.steps.find(
      (step) => step.with?.['product-identity-mode']
    );
    expect(setup?.with?.['product-identity-mode'], name).toBe('configured');
  }
  expect(checked).toBeGreaterThan(0);
  for (const file of ['verify-pr.yml', 'verify-full.yml']) {
    const plans = Object.values(read(file).workflow.jobs)
      .flatMap((job) => job.steps ?? [])
      .filter((step) => /\bplan:(fleet|foundation)\b/.test(step.run ?? ''));
    expect(plans, file).toEqual([]);
  }
});

test('automated Infra applies halt under factory-paused while lock recovery and restore drills stay permitted', () => {
  const { workflow } = read('infra.yml');
  for (const [id, unlockPattern, applyPattern] of [
    [
      'infra-repository-policy',
      '#unlock:repository-policy',
      '#apply:repository-policy',
    ],
    ['infra-fleet', null, '#apply:fleet'],
    ['infra-production', '#unlock:foundation', '#apply:foundation'],
  ] as const) {
    const steps = workflow.jobs[id]?.steps ?? [];
    const applyAt = steps.findIndex((step) => step.run?.includes(applyPattern));
    expect(applyAt, id).toBeGreaterThan(-1);
    const guardBeforeApply = steps
      .slice(0, applyAt)
      .some((step) => step.run?.includes('labels=factory-paused'));
    expect(guardBeforeApply, id).toBe(true);
    if (unlockPattern !== null) {
      const unlockAt = steps.findIndex((step) =>
        step.run?.includes(unlockPattern)
      );
      expect(unlockAt, id).toBeGreaterThan(-1);
      expect(steps[0]?.if, id).toContain('==');
      const postUnlockGuardAt = steps.findIndex(
        (step, index) =>
          index > unlockAt &&
          index < applyAt &&
          (step.run?.includes('labels=factory-paused') ?? false)
      );
      expect(postUnlockGuardAt, id).toBeGreaterThan(unlockAt);
    }
  }
  const drillSteps = workflow.jobs['infra-restore-drill']?.steps ?? [];
  expect(drillSteps.some((step) => step.run?.includes('factory-paused'))).toBe(
    false
  );
});
