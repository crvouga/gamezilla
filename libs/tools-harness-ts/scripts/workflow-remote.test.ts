import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';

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
    expect(deploy).toContain('run: bun run deploy:local');
    expect(deploy).not.toContain('run: bun run deploy\n');
    expect(deploy).toContain('require-main: ${{ !inputs.rehearsal }}');
  });

  // regression: release-pending-merges-replaced
  test('Release keeps the newest pending commit without interrupting an active deployment', () => {
    const deploy = Bun.YAML.parse(
      readFileSync(join(WORKFLOWS, 'deploy.yml'), 'utf8')
    ) as {
      on: Record<string, unknown>;
      concurrency: Record<string, unknown>;
      jobs: Record<
        string,
        {
          uses?: string;
          with?: Record<string, string>;
          needs?: string | string[];
          if?: string;
        }
      >;
    };
    expect(Object.keys(deploy.on)).toEqual(['push', 'workflow_dispatch']);
    expect(deploy.on['push']).toEqual({ branches: ['main'] });
    expect(deploy.concurrency).toEqual({
      group:
        "${{ inputs.rehearsal && format('deploy-rehearsal-{0}', github.ref) || 'deploy-main' }}",
      'cancel-in-progress': false,
    });
    // Both stages select the safety gate; nightly owns the complete catalog.
    expect(deploy.jobs['deploy-verify']).toMatchObject({
      uses: './.github/workflows/verify-full.yml',
    });
    expect(deploy.jobs['deploy-verify']).toHaveProperty(
      'with.profile',
      'release'
    );
    expect(deploy.jobs['deploy-verify']).toHaveProperty(
      'with.require-main',
      '${{ !inputs.rehearsal }}'
    );
    // A pull request enforced the advisories; Release reports what moved since.
    expect(deploy.jobs['deploy-verify']).toHaveProperty(
      'with.advisories',
      'report'
    );
    // Verification, then fleet, dev and production in order beside
    // repository policy, then the release tag.
    expect(deploy.jobs['deploy-repository-policy']!.needs).toBe(
      'deploy-verify'
    );
    expect(deploy.jobs['deploy-fleet']!.needs).toEqual([
      'deploy-verify',
      'deploy-await-health',
    ]);
    expect(deploy.jobs['deploy-dev']!.needs).toEqual([
      'deploy-verify',
      'deploy-await-health',
      'deploy-fleet',
    ]);
    expect(deploy.jobs['deploy-prd']!.needs).toEqual([
      'deploy-verify',
      'deploy-await-health',
      'deploy-fleet',
      'deploy-repository-policy',
    ]);
    expect(deploy.jobs['deploy-prd']).toHaveProperty(
      'steps',
      expect.arrayContaining([
        expect.objectContaining({
          name: 'Tag the commit and publish the release',
          if: "${{ success() && env.SECRETS_ENV == 'prd' }}",
        }),
      ])
    );
  });

  test('every Release job stops within 10 minutes, and a rehearsal is titled apart', () => {
    const deploy = Bun.YAML.parse(
      readFileSync(join(WORKFLOWS, 'deploy.yml'), 'utf8')
    ) as {
      'run-name': string;
      jobs: Record<string, { uses?: string; 'timeout-minutes'?: number }>;
    };
    for (const [id, job] of Object.entries(deploy.jobs)) {
      if (job.uses !== undefined) continue;
      expect(job['timeout-minutes'], id).toBeLessThanOrEqual(10);
    }
    expect(deploy['run-name']).toStartWith(
      "Release · ${{ inputs.rehearsal && 'rehearsal' || "
    );
  });
});

type ReleaseWorkflow = {
  'run-name': string;
  on: { workflow_dispatch: { inputs: Record<string, { type?: string }> } };
  jobs: Record<
    string,
    {
      permissions?: Record<string, string>;
      steps?: {
        id?: string;
        name?: string;
        if?: string;
        run?: string;
        env?: Record<string, string>;
      }[];
    }
  >;
};

function releaseWorkflow(): ReleaseWorkflow {
  return Bun.YAML.parse(
    readFileSync(join(WORKFLOWS, 'deploy.yml'), 'utf8')
  ) as ReleaseWorkflow;
}

// regression: release-queued-behind-release
describe('a push waiting behind a release', () => {
  const step = releaseWorkflow().jobs['deploy-verdict']?.steps?.find(
    (candidate) => candidate.name === 'Replace a push waiting for this release'
  );

  function replace(runs: readonly Record<string, unknown>[]) {
    const dir = mkdtempSync(join(tmpdir(), 'release-queued-'));
    try {
      writeFileSync(
        join(dir, 'runs.json'),
        JSON.stringify({ workflow_runs: runs })
      );
      writeFileSync(
        join(dir, 'gh'),
        `#!/bin/sh\necho "$*" >> "${dir}/calls"\nif [ "$1" = api ]; then cat "${dir}/runs.json"; fi\n`,
        { mode: 0o755 }
      );
      const result = spawnSync(
        'bash',
        ['-eo', 'pipefail', '-c', step?.run ?? ''],
        {
          env: {
            ...process.env,
            PATH: `${dir}:${process.env['PATH']}`,
            GITHUB_REPOSITORY: 'owner/repo',
            GITHUB_RUN_ID: '7',
            GITHUB_STEP_SUMMARY: join(dir, 'summary'),
          },
        }
      );
      const read = (file: string) =>
        existsSync(join(dir, file))
          ? readFileSync(join(dir, file), 'utf8')
          : '';
      return {
        status: result.status,
        calls: read('calls').trim().split('\n'),
        summary: read('summary'),
      };
    } finally {
      removeTree(dir);
    }
  }

  test('is replaced by a fresh push release of main as the release it waits for ends', () => {
    expect(step?.if).toBe(
      "${{ always() && steps.budget.outcome == 'success' }}"
    );
    expect(
      releaseWorkflow().jobs['deploy-verdict']?.permissions?.['actions']
    ).toBe('write');
    const result = replace([
      { id: 7, status: 'in_progress' },
      { id: 8, status: 'pending' },
      { id: 6, status: 'completed' },
    ]);
    expect(result.status).toBe(0);
    expect(result.calls[0]).toStartWith(
      'api repos/owner/repo/actions/workflows/deploy.yml/runs?branch=main&event=push&'
    );
    expect(result.calls[1]).toBe(
      'workflow run deploy.yml --repo owner/repo --ref main -f queued-push=true'
    );
    expect(result.summary).toContain('Release 8 waited behind this run');
  });

  test('nothing is dispatched when no push waits', () => {
    const result = replace([
      { id: 7, status: 'in_progress' },
      { id: 6, status: 'completed' },
    ]);
    expect(result.status).toBe(0);
    expect(result.calls).toHaveLength(1);
    expect(result.summary).toBe('');
  });

  test('the replacement is titled, timed and released as the push it replaces', () => {
    const workflow = releaseWorkflow();
    expect(workflow.on.workflow_dispatch.inputs['queued-push']?.type).toBe(
      'boolean'
    );
    expect(workflow['run-name']).toContain(
      "(github.event_name == 'push' || inputs.queued-push) && 'push'"
    );
    for (const job of ['deploy-dev', 'deploy-prd']) {
      const steps = workflow.jobs[job]?.steps ?? [];
      const fit = steps.find(
        (candidate) => candidate.name === 'Check the release fits the time left'
      );
      expect(fit?.env?.['RELEASE_TRIGGER']).toBe(
        "${{ (github.event_name == 'push' || inputs.queued-push) && 'push' || 'manual' }}"
      );
      expect(fit?.run).toContain('"$RELEASE_TRIGGER" == push');
      expect(
        steps.find((candidate) => candidate.id === 'deploy')?.env?.[
          'TOFU_RUNTIME_FOUNDATION'
        ]
      ).toBe("${{ github.event_name == 'push' || inputs.queued-push }}");
    }
  });
});
