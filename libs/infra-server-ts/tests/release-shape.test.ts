import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rollbackWorstCaseSeconds } from '@libs/infra-server-ts/release-health';
import { releaseOutputLines } from '@libs/infra-server-ts/release-outputs';

const ROOT = join(import.meta.dirname, '../../..');

type Job = {
  readonly name?: string;
  readonly needs?: string | readonly string[];
  readonly if?: string;
  readonly 'timeout-minutes'?: number;
  readonly concurrency?: { group: string; 'cancel-in-progress': boolean };
  readonly env?: Record<string, string>;
  readonly steps: readonly {
    readonly uses?: string;
    readonly run?: string;
    readonly name?: string;
  }[];
};

const deploy = Bun.YAML.parse(
  readFileSync(join(ROOT, '.github/workflows/deploy.yml'), 'utf8')
) as { jobs: Record<string, Job> };
const budgets = JSON.parse(
  readFileSync(join(ROOT, 'libs/tools-harness-ts/ci-budgets.json'), 'utf8')
) as {
  stages: {
    release: {
      ceilingSeconds: number;
      minimumRemainingSeconds: Record<
        string,
        { beforeSetup: number; beforeProduction?: number }
      >;
    };
  };
  throughput: {
    rollbackSeconds: number;
    serializedJobs: Record<
      string,
      { concurrencyGroup: string; budgetSeconds: number }
    >;
  };
};

test('builds run concurrently per commit and only the short promotion is serialized', () => {
  expect(deploy.jobs['release-build']?.concurrency).toEqual({
    group: 'release-build-${{ github.sha }}',
    'cancel-in-progress': false,
  });
  expect(deploy.jobs['release-promote']?.concurrency).toEqual({
    group: 'deploy-promote',
    'cancel-in-progress': false,
  });
  const serialized = Object.entries(deploy.jobs)
    .filter(([id]) => id !== 'deploy-rollback' && id !== 'release-recover')
    .filter(([, job]) => !job.concurrency?.group.includes('${{'))
    .map(([id, job]) => [id, job.concurrency?.group]);
  expect(Object.fromEntries(serialized)).toEqual(
    Object.fromEntries(
      Object.entries(budgets.throughput.serializedJobs).map(([id, job]) => [
        id,
        job.concurrencyGroup,
      ])
    )
  );
});

test('the serialized promotion installs no workspace and ships through one script', () => {
  const promote = deploy.jobs['release-promote']!;
  expect(promote.steps.some((s) => s.uses?.startsWith('./'))).toBe(false);
  expect(promote.steps.some((s) => /\bbun\b/.test(s.run ?? ''))).toBe(false);
  expect(promote.steps.some((s) => s.run?.includes('scripts/promote.ts'))).toBe(
    true
  );
  expect(promote.needs).toBe('release-build');
  expect(promote.if).toContain("outputs.mode == 'version'");
});

test('every release job declares its remaining-time minimums from the budget file', () => {
  const minimums = budgets.stages.release.minimumRemainingSeconds;
  for (const [id, minimum] of Object.entries(minimums)) {
    const env = deploy.jobs[id]?.env;
    expect(env?.['RELEASE_MINIMUM_BEFORE_SETUP'], id).toBe(
      String(minimum.beforeSetup)
    );
    expect(env?.['RELEASE_MINIMUM_BEFORE_PRODUCTION'], id).toBe(
      String(minimum.beforeProduction)
    );
  }
});

test('release and recovery jobs stay inside the release ceiling', () => {
  for (const [id, job] of Object.entries(deploy.jobs)) {
    expect(job['timeout-minutes'], id).toBeDefined();
    if (id === 'deploy-rollback') continue;
    expect((job['timeout-minutes'] ?? 0) * 60, id).toBeLessThanOrEqual(
      budgets.stages.release.ceilingSeconds
    );
  }
});

test('a failed release is followed by a recovery that ignores cancellations', () => {
  const recover = deploy.jobs['release-recover']!;
  expect(recover.name).toBe('Recover production');
  expect(recover.if).toContain('always()');
  expect(recover.if).not.toContain('cancelled()');
  expect(recover.if).toContain("needs.release-promote.result == 'failure'");
  expect(recover.if).toContain("needs.release-build.result == 'failure'");
  expect(recover.steps.some((s) => s.uses?.startsWith('./'))).toBe(false);
});

test('rollback verification fits the rollback budget in the budget file', () => {
  expect(budgets.throughput.rollbackSeconds).toBe(30);
  expect(rollbackWorstCaseSeconds({ reads: 1 })).toBeLessThanOrEqual(
    budgets.throughput.rollbackSeconds
  );
});

test('a built version reports its mode and id to the promotion', () => {
  expect(releaseOutputLines({ mode: 'version', versionId: 'v1' })).toEqual([
    'mode=version',
    'version_id=v1',
  ]);
  expect(releaseOutputLines({ mode: 'migration' })).toEqual([
    'mode=migration',
    'version_id=',
  ]);
});

test('cron schedules are script settings that a version promotion does not apply', () => {
  const wrangler = Bun.TOML.parse(
    readFileSync(join(ROOT, 'apps/product-ts/wrangler.toml'), 'utf8')
  ) as { triggers?: { crons?: string[] } };
  expect(wrangler.triggers?.crons).toEqual(['* * * * *']);
});
