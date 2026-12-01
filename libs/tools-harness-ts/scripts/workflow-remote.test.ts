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
    expect(deploy).toMatch(
      /^\s+run: (timeout .* )?bun run deploy:local build$/m
    );
    expect(deploy).toMatch(
      /^\s+run: (timeout .* )?bun run deploy:local full$/m
    );
    expect(deploy).not.toContain('run: bun run deploy\n');
  });

  // regression: release-pending-merges-replaced
  test('Release keeps the newest pending commit without interrupting an active deployment', () => {
    const deploy = Bun.YAML.parse(
      readFileSync(join(WORKFLOWS, 'deploy.yml'), 'utf8')
    ) as {
      on: Record<string, unknown>;
      concurrency?: unknown;
      jobs: Record<
        string,
        { environment?: string; uses?: string; concurrency?: unknown }
      >;
    };
    expect(Object.keys(deploy.on)).toEqual(['push', 'workflow_dispatch']);
    expect(deploy.on['push']).toEqual({ branches: ['main'] });
    expect(deploy.concurrency).toBeUndefined();
    expect(Object.keys(deploy.jobs)).toEqual([
      'release-build',
      'release-promote',
      'release-promote-migration',
      'release-data',
      'release-indexes',
      'release-recover',
      'deploy-rollback',
    ]);
    expect(deploy.jobs['release-build']!.concurrency).toEqual({
      group: 'release-build-${{ github.sha }}',
      'cancel-in-progress': false,
    });
    expect(deploy.jobs['release-promote']!.concurrency).toEqual({
      group: 'deploy-promote',
      'cancel-in-progress': false,
    });
    expect(deploy.jobs['deploy-rollback']!.concurrency).toEqual({
      group: 'deploy-rollback',
      'cancel-in-progress': false,
    });
    for (const job of Object.values(deploy.jobs)) {
      expect(job.environment).toBe('production');
      expect(job.uses).toBeUndefined();
    }
  });

  // regression: rollback-needs-a-working-main
  test('a dispatch rolls back without installing or building main', () => {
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
        {
          if?: string;
          steps: {
            uses?: string;
            run?: string;
            with?: Record<string, string>;
            env?: Record<string, string>;
          }[];
        }
      >;
    };
    const { inputs } = deploy.on.workflow_dispatch;
    expect(inputs['rollback']).toMatchObject({
      type: 'boolean',
      default: false,
    });
    expect(inputs['version_id']).toMatchObject({ type: 'string', default: '' });
    expect(deploy.jobs['release-build']!.if).toContain('!inputs.rollback');
    const rollback = deploy.jobs['deploy-rollback']!;
    expect(rollback.if).toBe(
      "github.ref == 'refs/heads/main' && inputs.rollback"
    );
    const uses = rollback.steps.map((step) => step.uses ?? '');
    expect(uses.some((u) => u.startsWith('./'))).toBe(false);
    expect(rollback.steps.some((step) => /\bbun\b/.test(step.run ?? ''))).toBe(
      false
    );
    const checkout = rollback.steps.find((step) =>
      step.uses?.startsWith('actions/checkout@')
    );
    expect(checkout?.with?.['sparse-checkout']).toContain(
      'libs/infra-server-ts/scripts/rollback.ts'
    );
    const run = rollback.steps.find((step) =>
      step.run?.includes('rollback.ts')
    );
    expect(run?.run).toBe('node libs/infra-server-ts/scripts/rollback.ts');
    expect(run?.env?.['VERSION_ID']).toBe('${{ inputs.version_id }}');
    expect(deploy['run-name']).toStartWith(
      "Release · ${{ inputs.rollback && 'rollback' || "
    );
  });
});
