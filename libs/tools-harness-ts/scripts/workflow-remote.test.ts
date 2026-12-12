import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { jsonField, jsonRecordField, jsonString } from './json-fields';
import { WORKFLOW_DISPATCH } from './workflow-remote';
import {
  type Fixture,
  isFixtureRecord,
  readYamlFixture,
  valueAt,
} from './yaml-fixture';

const WORKFLOWS = join(import.meta.dirname, '../../../.github/workflows');

function deployWorkflow(): Fixture {
  return readYamlFixture(join(WORKFLOWS, 'deploy.yml'));
}

function stepsOf(workflow: Fixture, job: string): Fixture[] {
  const steps = valueAt(workflow, 'jobs', job, 'steps');
  return Array.isArray(steps) ? steps.filter(isFixtureRecord) : [];
}

function releaseKeepsNewestPendingCommit(): void {
  const deploy = deployWorkflow();
  expect(Object.keys(jsonRecordField(deploy, 'on') ?? {})).toEqual([
    'push',
    'workflow_dispatch',
  ]);
  expect(valueAt(deploy, 'on', 'push')).toEqual({ branches: ['main'] });
  expect(valueAt(deploy, 'concurrency')).toBeUndefined();
  const jobs = jsonRecordField(deploy, 'jobs') ?? {};
  expect(Object.keys(jobs)).toEqual([
    'release-build',
    'release-integrity',
    'release-promote',
    'release-promote-migration',
    'release-data',
    'release-indexes',
    'release-recover',
    'deploy-rollback',
  ]);
  expect(valueAt(deploy, 'jobs', 'release-build', 'concurrency')).toEqual({
    group: 'release-build-${{ github.sha }}',
    'cancel-in-progress': false,
  });
  expect(valueAt(deploy, 'jobs', 'release-promote', 'concurrency')).toEqual({
    group: 'deploy-promote',
    'cancel-in-progress': false,
  });
  expect(valueAt(deploy, 'jobs', 'deploy-rollback', 'concurrency')).toEqual({
    group: 'deploy-rollback',
    'cancel-in-progress': false,
  });
  for (const job of Object.values(jobs)) {
    expect(jsonField(job, 'environment')).toBe('production');
    expect(jsonField(job, 'uses')).toBeUndefined();
  }
}

function dispatchRollsBackWithoutMain(): void {
  const deploy = deployWorkflow();
  const inputs =
    jsonRecordField(valueAt(deploy, 'on', 'workflow_dispatch'), 'inputs') ?? {};
  expect(inputs['rollback']).toMatchObject({
    type: 'boolean',
    default: false,
  });
  expect(inputs['version_id']).toMatchObject({ type: 'string', default: '' });
  expect(valueAt(deploy, 'jobs', 'release-build', 'if')).toContain(
    '!inputs.rollback'
  );
  expect(valueAt(deploy, 'jobs', 'deploy-rollback', 'if')).toBe(
    "github.ref == 'refs/heads/main' && inputs.rollback"
  );
  const rollback = stepsOf(deploy, 'deploy-rollback');
  const uses = rollback.map((step) => jsonString(step['uses']) ?? '');
  expect(uses.some((u) => u.startsWith('./'))).toBe(false);
  expect(
    rollback.some((step) => /\bbun\b/.test(jsonString(step['run']) ?? ''))
  ).toBe(false);
  const checkout = rollback.find((step) =>
    jsonString(step['uses'])?.startsWith('actions/checkout@')
  );
  expect(valueAt(checkout, 'with', 'sparse-checkout')).toContain(
    'libs/infra-server-ts/scripts/rollback.ts'
  );
  const run = rollback.find((step) =>
    jsonString(step['run'])?.includes('rollback.ts')
  );
  expect(run?.['run']).toBe('node libs/infra-server-ts/scripts/rollback.ts');
  expect(valueAt(run, 'env', 'VERSION_ID')).toBe('${{ inputs.version_id }}');
  expect(deploy['run-name']).toStartWith(
    "Release · ${{ inputs.rollback && 'rollback' || "
  );
}

describe('WORKFLOW_DISPATCH', () => {
  test('health follows the checkout; deploy ships main', () => {
    expect(WORKFLOW_DISPATCH.health).toEqual({
      workflow: 'health.yml',
      sync: 'branch',
      inputs: {},
    });
    expect(WORKFLOW_DISPATCH.deploy).toEqual({
      workflow: 'deploy.yml',
      sync: 'trunk',
      inputs: {},
    });
  });

  test('workflow jobs call the local runners', () => {
    const health = readFileSync(join(WORKFLOWS, 'health.yml'), 'utf8');
    const deploy = readFileSync(join(WORKFLOWS, 'deploy.yml'), 'utf8');
    expect(health).toContain('run: bun run health:local');
    expect(health).not.toContain('run: bun run health\n');
    expect(deploy).toMatch(
      /^\s+run: (timeout .* )?bun run deploy:local build$/m
    );
    expect(deploy).toMatch(
      /^\s+run: (timeout .* )?bun run deploy:local full$/m
    );
    expect(deploy).not.toContain('run: bun run deploy\n');
  });

  // regression: release-pending-merges-replaced
  test(
    'Release keeps the newest pending commit without interrupting an active deployment',
    releaseKeepsNewestPendingCommit
  );

  // regression: rollback-needs-a-working-main
  test(
    'a dispatch rolls back without installing or building main',
    dispatchRollsBackWithoutMain
  );
});

test('release indexes stay off the promotion path and leave cancellations to the watchdog', () => {
  const deploy = deployWorkflow();
  expect(valueAt(deploy, 'jobs', 'release-data', 'needs')).toEqual([
    'release-integrity',
  ]);
  for (const job of ['release-promote', 'release-promote-migration']) {
    expect(valueAt(deploy, 'jobs', job, 'needs')).toEqual([
      'release-integrity',
      'release-build',
      'release-data',
    ]);
  }
  expect(valueAt(deploy, 'jobs', 'release-indexes', 'needs')).toEqual([
    'release-build',
    'release-data',
  ]);
  expect(
    valueAt(deploy, 'jobs', 'release-indexes', 'permissions', 'actions')
  ).toBe('read');
  expect(
    stepsOf(deploy, 'release-indexes').some((step) =>
      jsonString(step['run'])?.includes('ci-watchdog-cli')
    )
  ).toBe(false);
  const watchdog = readYamlFixture(join(WORKFLOWS, 'ci-watchdog.yml'));
  expect(valueAt(watchdog, 'on', 'schedule')).toEqual([
    { cron: '*/5 * * * *' },
  ]);
  expect(
    valueAt(watchdog, 'jobs', 'ci-watchdog', 'permissions', 'actions')
  ).toBe('write');
});
