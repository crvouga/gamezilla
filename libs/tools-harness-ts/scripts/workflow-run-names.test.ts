import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NIGHTLY_VISUAL_JOBS } from './verify-nightly-verdict';

const WORKFLOWS_DIR = join(import.meta.dirname, '../../../.github/workflows');
const SEPARATOR = ' · ';

const TRIGGER_LABELS: Record<string, string> = {
  workflow_run: 'completed',
  pull_request: "format('pr #{0}', github.event.pull_request.number)",
  pull_request_target: "format('pr #{0}', github.event.pull_request.number)",
  push: "'push'",
  schedule: "'schedule'",
  workflow_dispatch: "'manual'",
};

type Workflow = {
  name: string;
  'run-name'?: string;
  on: Record<string, unknown>;
  jobs: Record<
    string,
    {
      name?: string;
      strategy?: {
        matrix?: { env?: unknown; shard?: unknown; revision?: unknown };
      };
    }
  >;
};

const WORKFLOWS: Record<string, { name: string; jobs: string }> = {
  'verify-nightly.yml': { name: 'Verify Nightly', jobs: 'verify-nightly' },
  'verify-full.yml': { name: 'Verify Full', jobs: 'verify' },
  'ci-failure-issues.yml': {
    name: 'CI Failure Issues',
    jobs: 'ci-failure-issues',
  },
  'verify-pr.yml': { name: 'Verify PR', jobs: 'verify' },
  'deploy.yml': { name: 'Release', jobs: 'deploy' },
  'infra.yml': { name: 'Infra', jobs: 'infra' },
  'health.yml': { name: 'Health', jobs: 'health' },
  'populate.yml': { name: 'Populate', jobs: 'populate' },
  'ci-watchdog.yml': { name: 'CI Watchdog', jobs: 'ci-watchdog' },
  'ci-budget-guard.yml': { name: 'CI Budget Guard', jobs: 'budget' },
};

const DESCRIBED_JOBS: Record<string, Record<string, string>> = {
  'deploy.yml': {
    'release-build': 'Build and upload release',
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
  },
};

const MATRIX_ENV = '${{ matrix.env }}';

const workflows = readdirSync(WORKFLOWS_DIR)
  .filter((file) => file.endsWith('.yml'))
  .map((file) => ({
    file,
    workflow: Bun.YAML.parse(
      readFileSync(join(WORKFLOWS_DIR, file), 'utf8')
    ) as Workflow,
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

describe.each(workflows)('$file', ({ file, workflow }) => {
  test('workflow name matches its display name', () => {
    expect(workflow.name).toBe(WORKFLOWS[file]!.name);
  });

  test('run-name is `<Workflow> · <trigger>`', () => {
    if (Object.keys(workflow.on).every((event) => event === 'workflow_call')) {
      expect(workflow['run-name']).toBeUndefined();
      return;
    }
    const runName = workflow['run-name'] ?? '';
    const segments = runName.split(SEPARATOR);
    expect(segments).toHaveLength(2);
    expect(runName).not.toMatch(/github\.(head_|base_)?ref/u);
    expect(segments[0]).toBe(workflow.name);
    for (const event of Object.keys(workflow.on).filter(
      (name) => name !== 'workflow_call'
    )) {
      const label = TRIGGER_LABELS[event];
      expect(label, `no trigger label for event ${event}`).toBeDefined();
      if (segments[1] === 'manual') expect(event).toBe('workflow_dispatch');
      else expect(segments[1]).toContain(label as string);
    }
  });

  // regression: visual-cohort-diagnostic-identity
  test('jobs are named `<prefix>[:<stage>]` after their id, `<prefix>:<env>` per env, or with their shard', () => {
    const prefix = WORKFLOWS[file]!.jobs;
    for (const [id, job] of Object.entries(workflow.jobs)) {
      const described = DESCRIBED_JOBS[file];
      if (described !== undefined) {
        expect(job.name).toBe(described[id]);
        continue;
      }
      const perEnv = job.strategy?.matrix?.env !== undefined;
      const perShard = job.strategy?.matrix?.shard !== undefined;
      expect(id === prefix || id.startsWith(`${prefix}-`)).toBe(true);
      const stage = id === prefix ? '' : `:${id.slice(prefix.length + 1)}`;
      if (job.strategy?.matrix?.revision !== undefined) {
        expect(job.name).toBe(
          `${prefix}${stage} (${'${{ matrix.revision }}'})`
        );
        continue;
      }
      if (id === 'verify-nightly-end') {
        expect(job.name).toBe(
          "${{ inputs.group && inputs.group != 'all' && 'verify-nightly:diagnostic' || 'verify-nightly:end' }}"
        );
        continue;
      }
      if (file === 'verify-nightly.yml' && NIGHTLY_VISUAL_JOBS.includes(id)) {
        expect(perShard, id).toBe(true);
        expect(job.name, id).toBe(
          'verify-nightly:visual (${{ matrix.shard }}/8)'
        );
        continue;
      }
      if (perShard) {
        expect(job.name?.split(' (')[0]).toBe(`${prefix}${stage}`);
        continue;
      }
      expect(job.name).toBe(
        perEnv ? `${prefix}:${MATRIX_ENV}` : `${prefix}${stage}`
      );
    }
  });
});
