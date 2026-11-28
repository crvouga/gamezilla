import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const WORKFLOWS = join(import.meta.dirname, '../../../.github/workflows');

type Step = {
  readonly name?: string;
  readonly run?: string;
  readonly with?: Readonly<Record<string, string>>;
};
type Job = {
  readonly needs?: readonly string[];
  readonly steps: readonly Step[];
};
type Workflow = {
  readonly on: {
    readonly push?: { readonly paths?: readonly string[] };
    readonly workflow_dispatch?: unknown;
  };
  readonly jobs: Readonly<Record<string, Job>>;
};

function read(file: string): { source: string; workflow: Workflow } {
  const source = readFileSync(join(WORKFLOWS, file), 'utf8');
  return { source, workflow: Bun.YAML.parse(source) as Workflow };
}

const TOFU_TASK =
  /#(apply|plan|drift|unlock):|scripts\/tofu\.ts|#retire:workers/;

test('OpenTofu applies when the stacks or the plan policy change, or on dispatch', () => {
  const { workflow } = read('infra.yml');
  expect(workflow.on.push?.paths).toEqual([
    'libs/infra-shared-ts/tofu/**',
    'libs/infra-shared-ts/policy/**',
    '.github/workflows/infra.yml',
  ]);
  expect(workflow.on.workflow_dispatch).toBeDefined();
});

test('production applies its foundation, then its edge, then retires superseded Workers', () => {
  const { workflow } = read('infra.yml');
  const production = workflow.jobs['infra-production'];
  expect(production?.needs).toEqual(['infra-repository-policy', 'infra-fleet']);
  const order = (production?.steps ?? []).flatMap((step) => {
    const task = /#(apply:foundation|apply:edge|retire:workers)\b/.exec(
      step.run ?? ''
    )?.[1];
    return task === undefined ? [] : [task];
  });
  expect(order).toEqual(['apply:foundation', 'apply:edge', 'retire:workers']);
});

test('only the Infra and Health workflows run OpenTofu', () => {
  for (const file of readdirSync(WORKFLOWS)) {
    const { workflow } = read(file);
    const runsTofu = Object.values(workflow.jobs).some((job) =>
      (job.steps ?? []).some((step) => TOFU_TASK.test(step.run ?? ''))
    );
    expect(runsTofu, file).toBe(file === 'infra.yml' || file === 'health.yml');
  }
});

// regression: pr-infra-plan-reads-fixture-state-bucket
// A plan reads the real stacks: under the fixture identity it named the
// fixture's state bucket and was refused (HTTP 403). Verify's jobs run under
// the fixture identity, so no plan runs there; Infra applies with the
// configured one.
test('every OpenTofu job runs with the configured product identity', () => {
  const { workflow } = read('infra.yml');
  for (const [name, job] of Object.entries(workflow.jobs)) {
    const setup = job.steps.find(
      (step) => step.with?.['product-identity-mode']
    );
    expect(setup?.with?.['product-identity-mode'], name).toBe('configured');
  }
  for (const file of ['verify-pr.yml', 'verify-full.yml']) {
    const plans = Object.values(read(file).workflow.jobs)
      .flatMap((job) => job.steps ?? [])
      .filter((step) => /\bplan:(fleet|foundation)\b/.test(step.run ?? ''));
    expect(plans, file).toEqual([]);
  }
});
