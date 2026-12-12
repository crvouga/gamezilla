import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rollbackWorstCaseSeconds } from '@libs/infra-server-ts/release-health';
import {
  dataOutputLines,
  parseClaimRecord,
  releaseOutputLines,
} from '@libs/infra-server-ts/release-outputs';
import {
  bool,
  dict,
  either,
  isJsonRecord,
  list,
  num,
  optional,
  parseShape,
  shape,
  text,
} from '@libs/infra-server-ts/wire-shape';
import { present } from '@pkgs/assert-root-shared-ts/present';

const ROOT = join(import.meta.dirname, '../../..');

const step = shape({
  uses: optional(text),
  run: optional(text),
  name: optional(text),
  with: optional(shape({ 'sparse-checkout': optional(text) })),
});

const job = shape({
  name: optional(text),
  needs: optional(either(text, list(text))),
  if: optional(text),
  'timeout-minutes': optional(num),
  concurrency: optional(shape({ group: text, 'cancel-in-progress': bool })),
  permissions: optional(dict(text)),
  env: optional(dict(text)),
  steps: list(step),
});

const deploy = parseShape(
  shape({ jobs: dict(job) }),
  Bun.YAML.parse(
    readFileSync(join(ROOT, '.github/workflows/deploy.yml'), 'utf8')
  ),
  'deploy workflow'
);
const budgets = parseShape(
  shape({
    stages: shape({
      release: shape({
        ceilingSeconds: num,
        minimumRemainingSeconds: dict(
          shape({ beforeSetup: num, beforeProduction: optional(num) })
        ),
      }),
    }),
    throughput: shape({
      rollbackSeconds: num,
      serializedJobs: dict(
        shape({ concurrencyGroup: text, budgetSeconds: num })
      ),
    }),
  }),
  JSON.parse(
    readFileSync(join(ROOT, 'libs/tools-harness-ts/ci-budgets.json'), 'utf8')
  ),
  'ci-budgets.json'
);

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
  const promote = present(
    deploy.jobs['release-promote'],
    "deploy.jobs['release-promote']"
  );
  expect(promote.steps.some((s) => s.uses?.startsWith('./'))).toBe(false);
  expect(promote.steps.some((s) => /\bbun\b/.test(s.run ?? ''))).toBe(false);
  expect(promote.steps.some((s) => s.run?.includes('scripts/promote.ts'))).toBe(
    true
  );
  expect(promote.needs).toEqual([
    'release-integrity',
    'release-build',
    'release-data',
  ]);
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
  const recover = present(
    deploy.jobs['release-recover'],
    "deploy.jobs['release-recover']"
  );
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
  const data = present(
    deploy.jobs['release-data'],
    "deploy.jobs['release-data']"
  );
  expect(data.concurrency).toEqual({
    group: 'release-data',
    'cancel-in-progress': false,
  });
  expect(data.steps.some((s) => s.run?.includes('deploy:local data'))).toBe(
    true
  );
  const build = present(
    deploy.jobs['release-build'],
    "deploy.jobs['release-build']"
  );
  expect(build.steps.some((s) => s.run?.includes('deploy:local data'))).toBe(
    false
  );
  expect(deploy.jobs['release-data']?.needs).toEqual(['release-integrity']);
  expect(deploy.jobs['release-build']?.needs).toBeUndefined();
  for (const id of ['release-promote', 'release-promote-migration']) {
    const job = present(deploy.jobs[id], 'deploy.jobs[id]');
    expect(job.needs, id).toEqual([
      'release-integrity',
      'release-build',
      'release-data',
    ]);
    expect(job.if, id).toContain(
      "needs.release-data.outputs.data == 'applied'"
    );
  }
  for (const id of ['release-indexes']) {
    const job = present(deploy.jobs[id], 'deploy.jobs[id]');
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
  const promote = present(
    deploy.jobs['release-promote'],
    "deploy.jobs['release-promote']"
  );
  expect(promote.steps.some((s) => s.run?.includes('scripts/promote.ts'))).toBe(
    true
  );
  const checkout = promote.steps.find((s) =>
    s.uses?.startsWith('actions/checkout@')
  );
  expect(checkout?.with?.['sparse-checkout']).toContain(
    'apps/product-ts/wrangler.toml'
  );
});

test('the worker declares no routes or domains a promotion would have to apply', () => {
  const wrangler = parseShape(
    isJsonRecord,
    Bun.TOML.parse(
      readFileSync(join(ROOT, 'apps/product-ts/wrangler.toml'), 'utf8')
    ),
    'wrangler.toml'
  );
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

test('automated release jobs enforce factory-paused while rollback and recovery stay available', () => {
  for (const id of [
    'release-build',
    'release-integrity',
    'release-data',
    'release-promote',
    'release-promote-migration',
    'release-indexes',
  ]) {
    const entry = present(deploy.jobs[id], id);
    expect(entry.permissions?.['issues'], id).toBe('read');
    expect(
      entry.steps.some((s) => (s.run ?? '').includes('labels=factory-paused')),
      id
    ).toBe(true);
  }
  for (const id of ['deploy-rollback', 'release-recover']) {
    const entry = present(deploy.jobs[id], id);
    expect(
      entry.steps.some((s) => (s.run ?? '').includes('factory-paused')),
      id
    ).toBe(false);
  }
});
