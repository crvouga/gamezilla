import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  arrayOf,
  checked,
  isAny,
  isString,
  objectOf,
  optional,
  recordOf,
} from './checked-shape';

const workflow = checked(
  objectOf({
    on: objectOf({
      workflow_run: objectOf({
        workflows: arrayOf(isString),
        branches: arrayOf(isString),
      }),
    }),
    jobs: recordOf(
      objectOf({
        if: optional(isString),
        steps: optional(arrayOf(objectOf({ with: optional(recordOf(isAny)) }))),
      })
    ),
  }),
  Bun.YAML.parse(
    readFileSync(
      new URL(
        '../../../.github/workflows/ci-failure-issues.yml',
        import.meta.url
      ),
      'utf8'
    )
  ),
  'ci-failure-issues.yml'
);
const ciFailureJob = present(
  workflow.jobs['ci-failure-issues'],
  "workflow.jobs['ci-failure-issues']"
);
const stepWith = present(
  present(ciFailureJob.steps?.[0], "ci-failure-issues job's steps[0]").with,
  "ci-failure-issues job's steps[0].with"
);
const script = checked(
  isString,
  stepWith['script'],
  'the ci-failure-issues script'
);
const factoryOn = checked(
  objectOf({
    issues: optional(objectOf({ types: optional(arrayOf(isString)) })),
    workflow_dispatch: optional(isAny),
    schedule: optional(isAny),
  }),
  checked(
    objectOf({ on: isAny }),
    Bun.YAML.parse(
      readFileSync(
        new URL(
          '../../../.github/workflows/issue-factory.yml',
          import.meta.url
        ),
        'utf8'
      )
    ),
    'issue-factory.yml'
  ).on,
  'issue-factory.yml on'
);
function execute(
  github: unknown,
  context: unknown,
  process: unknown
): Promise<void> {
  return runInNewContext(`(async () => {${script}})()`, {
    github,
    context,
    process,
  });
}

type Entry = { number: number; title: string; body: string };

function reporter() {
  const issues: Entry[] = [];
  const comments: { body: string }[] = [];
  const context = {
    repo: { owner: 'owner', repo: 'repo' },
    payload: {
      workflow: { name: 'Infra' },
      workflow_run: {
        id: 46357145523,
        run_attempt: 1,
        name: 'Infra · push',
        head_branch: 'main',
        head_repository: { full_name: 'owner/repo' },
        head_sha: 'abc',
        html_url: 'https://example.test/run/46357145523',
        conclusion: 'failure',
      },
    },
  };
  const github = {
    paginate: async (method: () => unknown) => method(),
    rest: {
      actions: {
        listJobsForWorkflowRun: () => [
          {
            name: 'Foundation',
            conclusion: 'failure',
            html_url: 'https://example.test/job',
          },
        ],
      },
      issues: {
        listForRepo: () => issues,
        listComments: () => comments,
        listLabelsForRepo: () => [{ name: 'ci-failure' }],
        createLabel: async () => {},
        create: async (entry: Entry) => {
          issues.push({ ...entry, number: issues.length + 1 });
        },
        createComment: async (entry: { body: string }) => {
          comments.push(entry);
        },
      },
    },
  };
  return {
    issues,
    comments,
    context,
    run: () => execute(github, context, { env: { CI_TRIAGE_OWNER: 'owner' } }),
  };
}

// regression: important-ci-failures-without-issues
test('Infra failure creates a queued issue with evidence and repeat delivery is idempotent', async () => {
  const report = reporter();
  await report.run();
  await report.run();
  expect(report.issues).toHaveLength(1);
  expect(report.comments).toHaveLength(0);
  expect(present(report.issues[0], 'report.issues[0]').title).toBe(
    'Infra is failing on main'
  );
  expect(present(report.issues[0], 'report.issues[0]').body).toContain(
    '[Foundation](https://example.test/job)'
  );
  report.context.payload.workflow_run.run_attempt = 2;
  await report.run();
  await report.run();
  expect(report.issues).toHaveLength(1);
  expect(report.comments).toHaveLength(1);
});

test('completion reporting covers all important workflows without running failed source', () => {
  expect(workflow.on.workflow_run.workflows).toEqual([
    'Verify Full',
    'Verify Nightly',
    'Release',
    'Infra',
    'Health',
    'CI Watchdog',
    'Issue Factory',
  ]);
  expect(workflow.on.workflow_run.branches).toEqual(['main']);
  expect(ciFailureJob.if).toContain(
    "github.event.workflow_run.head_branch == 'main'"
  );
  expect(ciFailureJob.if).toContain(
    'github.event.workflow_run.head_repository.full_name == github.repository'
  );
  expect(script).not.toContain('exec(');
});

test('fork main failures cannot update the production workflow issue', async () => {
  const report = reporter();
  await report.run();
  report.context.payload.workflow_run.head_repository.full_name = 'fork/repo';
  await report.run();
  expect(report.issues.map((issue) => issue.title)).toEqual([
    'Infra is failing on main',
    'Infra is failing on fork/repo:main',
  ]);
});

test('an issue read failure propagates without creating a duplicate', async () => {
  await expect(
    execute(
      {
        paginate: async () => {
          throw new Error('Forbidden');
        },
        rest: { issues: {} },
      },
      reporter().context,
      {}
    )
  ).rejects.toThrow('Forbidden');
});

test('failure reporting keeps the job token because a repository secret is rejected on this workflow_run', () => {
  expect(stepWith['github-token']).toBeUndefined();
  expect(script).not.toContain('secrets.');
  expect(script).not.toContain('${{');
  expect(factoryOn.schedule).toBeUndefined();
  expect(factoryOn.issues?.types).toEqual(['opened', 'reopened']);
  expect(factoryOn.workflow_dispatch).toBeDefined();
});

// regression: ci-failure-issue-titled-by-run-name
test('every run of a workflow shares its issue whatever the run is titled', async () => {
  const report = reporter();
  await report.run();
  report.context.payload.workflow_run.id = 46357145524;
  report.context.payload.workflow_run.name = 'Infra · manual';
  await report.run();
  expect(report.issues.map((issue) => issue.title)).toEqual([
    'Infra is failing on main',
  ]);
  expect(report.comments).toHaveLength(1);
});
