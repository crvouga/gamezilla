import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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
import { loadFactoryConfig } from './factory-config';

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
const NOW = Date.parse('2026-12-07T12:00:00Z');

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

type Entry = {
  number: number;
  title: string;
  body: string;
  labels: { name: string }[];
  user: { login: string };
  state: 'open' | 'closed';
  created_at: string;
};

type IssueQuery = { state?: string; labels?: string; creator?: string };

type NewEntry = { title: string; body: string; labels: string[] };

function matches(issue: Entry, query: IssueQuery): boolean {
  return (
    (query.state === undefined ||
      query.state === 'all' ||
      issue.state === query.state) &&
    (query.labels === undefined ||
      issue.labels.some((label) => label.name === query.labels)) &&
    (query.creator === undefined || issue.user.login === query.creator)
  );
}

function issueOf(number: number, entry: NewEntry, createdAt: string): Entry {
  return {
    number,
    title: entry.title,
    body: entry.body,
    labels: entry.labels.map((name) => ({ name })),
    user: { login: 'github-actions[bot]' },
    state: 'open',
    created_at: createdAt,
  };
}

function runContext() {
  return {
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
        updated_at: new Date(NOW).toISOString(),
      },
    },
  };
}

function labelMethods(issues: Entry[]) {
  const issueNamed = (number: number) =>
    present(
      issues.find((issue) => issue.number === number),
      `issue #${String(number)}`
    );
  return {
    addLabels: async (entry: { issue_number: number; labels: string[] }) => {
      const issue = issueNamed(entry.issue_number);
      for (const name of entry.labels) {
        if (!issue.labels.some((label) => label.name === name)) {
          issue.labels.push({ name });
        }
      }
    },
    removeLabel: async (entry: { issue_number: number; name: string }) => {
      const issue = issueNamed(entry.issue_number);
      issue.labels = issue.labels.filter((label) => label.name !== entry.name);
    },
  };
}

function reporter() {
  const issues: Entry[] = [];
  const comments: { issue_number: number; body: string }[] = [];
  const context = runContext();
  const github = {
    paginate: async (method: (params: unknown) => unknown, params: unknown) =>
      method(params),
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
        listForRepo: (query: IssueQuery) =>
          issues.filter((issue) => matches(issue, query)),
        listComments: (query: { issue_number: number }) =>
          comments.filter(
            (comment) => comment.issue_number === query.issue_number
          ),
        listLabelsForRepo: () => [{ name: 'ci-failure' }],
        createLabel: async () => {},
        create: async (entry: NewEntry) => {
          issues.push(
            issueOf(issues.length + 1, entry, new Date(NOW).toISOString())
          );
        },
        createComment: async (entry: {
          issue_number: number;
          body: string;
        }) => {
          comments.push(entry);
        },
        ...labelMethods(issues),
      },
    },
  };
  const seed = (title: string, labels: string[], minutesAgo: number) => {
    issues.push(
      issueOf(
        issues.length + 1,
        { title, body: '', labels },
        new Date(NOW - minutesAgo * 60_000).toISOString()
      )
    );
  };
  return {
    issues,
    comments,
    context,
    seed,
    run: () => execute(github, context, { env: { CI_TRIAGE_OWNER: 'owner' } }),
  };
}

const labelNames = (issue: Entry | undefined) =>
  present(issue, 'issue').labels.map((label) => label.name);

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

test('a new failure issue enters the agent queue', async () => {
  const report = reporter();
  await report.run();
  expect(labelNames(report.issues[0])).toEqual(['ci-failure', 'agent-ready']);
});

test('a recurring failure re-queues its issue and frees a stale claim', async () => {
  const report = reporter();
  report.seed('Infra is failing on main', ['ci-failure', 'claimed'], 5);
  await report.run();
  expect(report.issues).toHaveLength(1);
  expect(report.comments).toHaveLength(1);
  expect(labelNames(report.issues[0])).toEqual(['ci-failure', 'agent-ready']);
});

test('a recurring failure takes its issue back out of triage', async () => {
  const report = reporter();
  report.seed('Infra is failing on main', ['ci-failure', 'triage'], 5);
  await report.run();
  expect(labelNames(report.issues[0])).toEqual(['ci-failure', 'agent-ready']);
});

test('a fourth failure issue within the hour pauses the factory instead', async () => {
  const report = reporter();
  for (const name of ['Health', 'Release', 'Verify Full']) {
    report.seed(`${name} is failing on main`, ['ci-failure'], 10);
  }
  await report.run();
  expect(report.issues.map((issue) => issue.title)).not.toContain(
    'Infra is failing on main'
  );
  const control = report.issues.find(
    (issue) => issue.title === 'Software factory control'
  );
  expect(labelNames(control)).toEqual(['factory-paused']);
  expect(present(control, 'control').body).toContain(
    'Infra is failing on main'
  );
  report.context.payload.workflow_run.run_attempt = 2;
  await report.run();
  expect(
    report.issues.filter((issue) => issue.title === 'Software factory control')
  ).toHaveLength(1);
  expect(report.comments).toHaveLength(1);
});

test('failure issues older than the window do not trip the breaker', async () => {
  const report = reporter();
  for (const name of ['Health', 'Release', 'Verify Full']) {
    report.seed(`${name} is failing on main`, ['ci-failure'], 61);
  }
  await report.run();
  expect(report.issues.map((issue) => issue.title)).toContain(
    'Infra is failing on main'
  );
});

test('uses the label names and control issue title from the factory config', () => {
  const config = loadFactoryConfig(join(import.meta.dirname, '../../..'));
  expect(script).toContain(`ready: '${config.labels.ready}'`);
  expect(script).toContain(`claimed: '${config.labels.claimed}'`);
  expect(script).toContain(`triage: '${config.labels.triage}'`);
  expect(script).toContain(`paused: '${config.labels.paused}'`);
  expect(script).toContain(`'${config.labels.ciFailure}'`);
  expect(script).toContain(`control: '${config.controlIssueTitle}'`);
  expect(script).toContain(
    `maxIssues: ${String(config.failureBreaker.maxIssues)}, windowMinutes: ${String(config.failureBreaker.windowMinutes)}`
  );
  expect(config.trusted).toContain('github-actions[bot]');
});

test('suppresses Release and Infra failure issues while factory-paused is active without hiding other failures', async () => {
  const report = reporter();
  report.seed('Software factory control', ['factory-paused'], 5);
  await report.run();
  report.context.payload.workflow.name = 'Release';
  await report.run();
  expect(report.issues.map((issue) => issue.title)).toEqual([
    'Software factory control',
  ]);
  report.context.payload.workflow.name = 'Verify Nightly';
  await report.run();
  expect(report.issues.map((issue) => issue.title)).toEqual([
    'Software factory control',
    'Verify Nightly is failing on main',
  ]);
});
