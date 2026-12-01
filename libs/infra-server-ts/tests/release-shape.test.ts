import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rollbackWorstCaseSeconds } from '@libs/infra-server-ts/release-health';
import {
  dataOutputLines,
  parseClaimRecord,
  releaseOutputLines,
} from '@libs/infra-server-ts/release-outputs';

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
    readonly 'continue-on-error'?: boolean;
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
  expect(promote.needs).toEqual(['release-build', 'release-data']);
  expect(promote.if).toContain("outputs.mode == 'version'");
  expect(promote.if).toContain("needs.release-data.outputs.data == 'applied'");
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

test('release data is published by one serialized job that every shipping job waits for', () => {
  const data = deploy.jobs['release-data']!;
  expect(data.concurrency).toEqual({
    group: 'release-data',
    'cancel-in-progress': false,
  });
  expect(data.steps.some((s) => s.run?.includes('deploy:local data'))).toBe(
    true
  );
  const build = deploy.jobs['release-build']!;
  expect(build.steps.some((s) => s.run?.includes('deploy:local data'))).toBe(
    false
  );
  for (const id of [
    'release-promote',
    'release-promote-migration',
    'release-indexes',
  ]) {
    const job = deploy.jobs[id]!;
    expect(job.needs, id).toEqual(['release-build', 'release-data']);
    expect(job.if, id).toContain(
      "needs.release-data.outputs.data == 'applied'"
    );
  }
  expect(deploy.jobs['release-recover']?.if).toContain(
    "needs.release-data.result == 'failure'"
  );
});

test('the promotion reads the committed cron schedule through its sparse checkout', () => {
  const promote = deploy.jobs['release-promote']!;
  expect(promote.steps.some((s) => s.run?.includes('scripts/promote.ts'))).toBe(
    true
  );
  const sparse = deploy.jobs['release-promote']!.steps.find((s) =>
    s.uses?.startsWith('actions/checkout@')
  ) as { with?: { 'sparse-checkout'?: string } } | undefined;
  expect(sparse?.with?.['sparse-checkout']).toContain(
    'apps/product-ts/wrangler.toml'
  );
});

test('the worker declares no routes or domains a promotion would have to apply', () => {
  const wrangler = Bun.TOML.parse(
    readFileSync(join(ROOT, 'apps/product-ts/wrangler.toml'), 'utf8')
  ) as Record<string, unknown>;
  for (const key of ['routes', 'route', 'custom_domains', 'zone_id']) {
    expect(wrangler[key], key).toBeUndefined();
  }
});

test('a build reports whether its data was published', () => {
  expect(dataOutputLines('applied')).toEqual(['data=applied']);
  expect(parseClaimRecord('{"sequence":9,"outcome":"claimed"}')).toBe(
    'applied'
  );
  expect(parseClaimRecord('{"sequence":9,"outcome":"superseded"}')).toBe(
    'superseded'
  );
  expect(() => parseClaimRecord('{}')).toThrow('no outcome');
});

test('the watchdog sweep never lengthens the release: it follows the index reconcile, bounded and non-blocking', () => {
  const steps = deploy.jobs['release-indexes']!.steps;
  const reconcile = steps.findIndex((s) =>
    s.run?.includes('deploy:local indexes')
  );
  const sweep = steps.findIndex((s) =>
    s.run?.includes('ci-watchdog-cli.ts --sweep')
  );
  expect(reconcile).toBeGreaterThan(-1);
  expect(sweep).toBeGreaterThan(reconcile);
  expect(steps[sweep]!['continue-on-error']).toBe(true);
  expect(steps[sweep]!.run).toMatch(/timeout (--kill-after=\d+ )?\d+ /);
});
