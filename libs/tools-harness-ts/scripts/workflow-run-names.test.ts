import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { isRecord, type JsonRecord } from './json-narrow';
import {
  NIGHTLY_COVERAGE_JOBS,
  NIGHTLY_VISUAL_JOBS,
} from './verify-nightly-verdict';
import { fieldOf, parseWorkflowYaml, recordEntries } from './workflow-yaml';

const WORKFLOWS_DIR = join(import.meta.dirname, '../../../.github/workflows');
const SEPARATOR = ' · ';

const TRIGGER_LABELS: Record<string, string> = {
  workflow_run: 'completed',
  issues: "format('issue #{0}', github.event.issue.number)",
  pull_request: "format('pr #{0}', github.event.pull_request.number)",
  pull_request_target: "format('pr #{0}', github.event.pull_request.number)",
  pull_request_review: "format('pr #{0}', github.event.pull_request.number)",
  merge_group: "format('queue {0}', github.event.merge_group.head_sha)",
  push: "'push'",
  schedule: "'schedule'",
  workflow_dispatch: "'manual'",
  check_suite: "format('check #{0}', github.event.check_suite.id)",
};

type WorkflowJob = {
  readonly name: unknown;
  readonly matrix: Readonly<Record<string, unknown>>;
};

type Workflow = {
  readonly name: unknown;
  readonly runName: unknown;
  readonly on: Readonly<Record<string, unknown>>;
  readonly jobs: Readonly<Record<string, WorkflowJob>>;
};

const WORKFLOWS: Record<string, { name: string; jobs: string }> = {
  'typecheck-cache.yml': {
    name: 'Warm TypeScript cache',
    jobs: 'typecheck-cache',
  },
  'verify-nightly.yml': { name: 'Verify Nightly', jobs: 'verify-nightly' },
  'verify-full.yml': { name: 'Verify Full', jobs: 'verify' },
  'ci-failure-issues.yml': {
    name: 'CI Failure Issues',
    jobs: 'ci-failure-issues',
  },
  'verify-pr.yml': { name: 'Verify PR', jobs: 'verify' },
  'verify-merge-queue.yml': { name: 'Verify Merge Queue', jobs: 'verify' },
  'deploy.yml': { name: 'Release', jobs: 'deploy' },
  'infra.yml': { name: 'Infra', jobs: 'infra' },
  'health.yml': { name: 'Health', jobs: 'health' },
  'mobile.yml': { name: 'Mobile', jobs: 'mobile' },
  'production-diagnostics.yml': {
    name: 'Production diagnostics',
    jobs: 'production-diagnostics',
  },
  'populate.yml': { name: 'Populate', jobs: 'populate' },
  'ci-watchdog.yml': { name: 'CI Watchdog', jobs: 'ci-watchdog' },
  'factory-scope.yml': { name: 'Factory Scope', jobs: 'factory-scope' },
};

const DESCRIBED_JOBS: Record<string, Record<string, string>> = {
  'deploy.yml': {
    'release-build': 'Build and upload release',
    'release-integrity': 'Check release integrity',
    'release-promote': 'Promote release',
    'release-promote-migration':
      'Promote release with Durable Object migration',
    'release-data': 'Publish release data',
    'release-indexes': 'Reconcile workload indexes',
    'release-recover': 'Recover production',
    'deploy-rollback': 'Roll production back',
  },
  'infra.yml': {
    'infra-repository-policy': 'Repository policy and alerting',
    'infra-fleet': 'Shared services',
    'infra-production': 'Production foundation and edge',
    'infra-restore-drill': 'Restore drill',
    'retire-ci-bucket': 'Retire unused CI artifact bucket',
  },
};

const MATRIX_ENV = '${{ matrix.env }}';

function jobOf(job: unknown): WorkflowJob {
  const matrix = fieldOf(fieldOf(job, 'strategy'), 'matrix');
  return {
    name: fieldOf(job, 'name'),
    matrix: isRecord(matrix) ? matrix : {},
  };
}

function parseWorkflow(source: JsonRecord): Workflow {
  const on = source['on'];
  if (!isRecord(on)) throw new TypeError('a workflow needs an on mapping');
  const jobs = recordEntries(source['jobs'], 'jobs').map(
    ([id, job]): [string, WorkflowJob] => [id, jobOf(job)]
  );
  return {
    name: source['name'],
    runName: source['run-name'],
    on,
    jobs: Object.fromEntries(jobs),
  };
}

const workflows = readdirSync(WORKFLOWS_DIR)
  .filter((file) => file.endsWith('.yml'))
  .map((file) => ({
    file,
    workflow: parseWorkflow(
      parseWorkflowYaml(readFileSync(join(WORKFLOWS_DIR, file), 'utf8'), file)
    ),
  }));

// regression: ci-provider-native-workflows-missing-auth
// regression: ci-provider-migration-workflow-on-feature-branch
test('Verify PR, Verify Nightly, Release, Infra and Health have one native workflow source', () => {
  expect(workflows.map(({ file }) => file)).not.toContain(
    'temporary-ci-migration.yml'
  );
  expect(workflows.map(({ file }) => file).sort()).toEqual(
    Object.keys(WORKFLOWS).sort()
  );
});

function expectRunName(workflow: Workflow): void {
  if (Object.keys(workflow.on).every((event) => event === 'workflow_call')) {
    expect(workflow.runName).toBeUndefined();
    return;
  }
  const runName = typeof workflow.runName === 'string' ? workflow.runName : '';
  const segments = runName.split(SEPARATOR);
  expect(segments).toHaveLength(2);
  expect(runName).not.toMatch(/github\.(head_|base_)?ref/u);
  expect(workflow.name).toBe(segments[0]);
  for (const event of Object.keys(workflow.on).filter(
    (name) => name !== 'workflow_call'
  )) {
    const label = TRIGGER_LABELS[event];
    expect(label, `no trigger label for event ${event}`).toBeDefined();
    if (segments[1] === 'manual') expect(event).toBe('workflow_dispatch');
    else expect(segments[1]).toContain(label);
  }
}

function nameBeforeShard(name: unknown): string | undefined {
  return typeof name === 'string' ? name.split(' (')[0] : undefined;
}

type JobSite = {
  readonly file: string;
  readonly prefix: string;
  readonly stage: string;
  readonly id: string;
};

function nightlySplitJobName(file: string, id: string): string | undefined {
  if (file !== 'verify-nightly.yml') return undefined;
  if (NIGHTLY_VISUAL_JOBS.includes(id))
    return 'verify-nightly:visual (${{ matrix.shard }}/8)';
  if (NIGHTLY_COVERAGE_JOBS.includes(id))
    return 'verify-nightly:coverage (${{ matrix.shard }}/2)';
  return undefined;
}

function expectNamedByMatrix(site: JobSite, job: WorkflowJob): void {
  const { file, prefix, stage, id } = site;
  const matrix = job.matrix;
  if (matrix['revision'] !== undefined) {
    expect(job.name).toBe(`${prefix}${stage} (${'${{ matrix.revision }}'})`);
    return;
  }
  if (id === 'verify-nightly-end') {
    expect(job.name).toBe(
      "${{ inputs.group && inputs.group != 'all' && 'verify-nightly:diagnostic' || 'verify-nightly:end' }}"
    );
    return;
  }
  const splitName = nightlySplitJobName(file, id);
  if (splitName !== undefined) {
    expect(matrix['shard'] !== undefined, id).toBe(true);
    expect(job.name, id).toBe(splitName);
    return;
  }
  if (matrix['shard'] !== undefined) {
    expect(nameBeforeShard(job.name)).toBe(`${prefix}${stage}`);
    return;
  }
  expect(job.name).toBe(
    matrix['env'] !== undefined
      ? `${prefix}:${MATRIX_ENV}`
      : `${prefix}${stage}`
  );
}

function expectJobName(
  file: string,
  prefix: string,
  id: string,
  job: WorkflowJob
): void {
  const described = DESCRIBED_JOBS[file];
  if (described !== undefined) {
    expect(job.name).toBe(described[id]);
    return;
  }
  expect(id === prefix || id.startsWith(`${prefix}-`)).toBe(true);
  const stage = id === prefix ? '' : `:${id.slice(prefix.length + 1)}`;
  expectNamedByMatrix({ file, prefix, stage, id }, job);
}

describe.each(workflows)('$file', ({ file, workflow }) => {
  test('workflow name matches its display name', () => {
    expect(workflow.name).toBe(
      present(WORKFLOWS[file], 'WORKFLOWS[file]').name
    );
  });

  test('run-name is `<Workflow> · <trigger>`', () => {
    expectRunName(workflow);
  });

  // regression: visual-cohort-diagnostic-identity
  test('jobs are named `<prefix>[:<stage>]` after their id, `<prefix>:<env>` per env, or with their shard', () => {
    const prefix = present(WORKFLOWS[file], 'WORKFLOWS[file]').jobs;
    for (const [id, job] of Object.entries(workflow.jobs))
      expectJobName(file, prefix, id, job);
  });
});
