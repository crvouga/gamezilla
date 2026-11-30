import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { WORKFLOW_DISPATCH } from './workflow-remote';

const WORKFLOWS = join(import.meta.dirname, '../../../.github/workflows');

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
    // Release runs the local runner under its deadline (`timeout …`).
    expect(deploy).toMatch(/^\s+run: (timeout .* )?bun run deploy:local$/m);
    expect(deploy).not.toContain('run: bun run deploy\n');
  });

  // regression: release-pending-merges-replaced
  test('Release keeps the newest pending commit without interrupting an active deployment', () => {
    const deploy = Bun.YAML.parse(
      readFileSync(join(WORKFLOWS, 'deploy.yml'), 'utf8')
    ) as {
      on: Record<string, unknown>;
      concurrency: Record<string, unknown>;
      jobs: Record<string, { environment?: string; uses?: string }>;
    };
    expect(Object.keys(deploy.on)).toEqual(['push', 'workflow_dispatch']);
    expect(deploy.on['push']).toEqual({ branches: ['main'] });
    expect(deploy.concurrency).toEqual({
      group: 'deploy-main',
      'cancel-in-progress': false,
    });
    // Verify PR is the gate: Release ships production in one job.
    expect(Object.keys(deploy.jobs)).toEqual(['deploy-prd']);
    expect(deploy.jobs['deploy-prd']!.environment).toBe('production');
    expect(deploy.jobs['deploy-prd']!.uses).toBeUndefined();
  });

  test('a dispatch rolls back only when asked, to a named or the previous version', () => {
    const deploy = Bun.YAML.parse(
      readFileSync(join(WORKFLOWS, 'deploy.yml'), 'utf8')
    ) as {
      'run-name': string;
      on: {
        workflow_dispatch: {
          inputs: Record<string, { type: string; default: unknown }>;
        };
      };
      jobs: Record<
        string,
        { steps: { if?: string; run?: string; env?: Record<string, string> }[] }
      >;
    };
    const { inputs } = deploy.on.workflow_dispatch;
    expect(inputs['rollback']).toMatchObject({
      type: 'boolean',
      default: false,
    });
    expect(inputs['version_id']).toMatchObject({ type: 'string', default: '' });
    const steps = deploy.jobs['deploy-prd']!.steps;
    const release = steps.find((step) =>
      step.run?.endsWith(' bun run deploy:local')
    );
    const rollback = steps.find((step) => step.run?.includes('rollback.ts'));
    expect(release?.if).toBe('${{ !inputs.rollback }}');
    expect(rollback?.if).toBe('${{ inputs.rollback }}');
    expect(rollback?.env?.['VERSION_ID']).toBe('${{ inputs.version_id }}');
    expect(deploy['run-name']).toStartWith(
      "Release · ${{ inputs.rollback && 'rollback' || "
    );
  });
});
