import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { arrayOf, isRecord, isString, optional } from './json-narrow';
import { decodePlan, encodePlan } from './verify-plan-transfer';

type Step = {
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, unknown>;
};
type Job = { outputs?: Record<string, unknown>; steps: readonly Step[] };

function isStep(value: unknown): value is Step {
  return (
    isRecord(value) &&
    optional(isString)(value['uses']) &&
    optional(isString)(value['run']) &&
    optional(isRecord)(value['with']) &&
    optional(isRecord)(value['env'])
  );
}

function isJob(value: unknown): value is Job {
  return (
    isRecord(value) &&
    optional(isRecord)(value['outputs']) &&
    arrayOf(isStep)(value['steps'])
  );
}

function workflowJobs(text: string): Record<string, Job> {
  const parsed: unknown = Bun.YAML.parse(text);
  if (!isRecord(parsed) || !isRecord(parsed['jobs']))
    throw new TypeError('workflow has no jobs object');
  const jobs: Record<string, Job> = {};
  for (const [name, job] of Object.entries(parsed['jobs'])) {
    if (!isJob(job)) throw new TypeError(`job ${name} has an unexpected shape`);
    jobs[name] = job;
  }
  return jobs;
}

// regression: github-verify-plan-output-secret-masking
test('Verification transfers the immutable plan as a CI artifact rather than a masked job output', () => {
  const text = readFileSync(
    join(import.meta.dirname, '../../../.github/workflows/verify-full.yml'),
    'utf8'
  );
  const jobs = workflowJobs(text);
  expect(
    Object.keys(
      present(jobs['verify-start'], "jobs['verify-start']").outputs ?? {}
    )
  ).toEqual(['reuse-shared', 'shards', 'consumers', 'single_runner']);
  const upload = present(
    jobs['verify-start'],
    "jobs['verify-start']"
  ).steps.find(
    (step) =>
      step.uses?.startsWith('actions/upload-artifact@') &&
      step.with?.['name'] === 'verify-plan'
  );
  expect(upload?.with?.['path']).toBe('.cache/verify-ci/plan.payload');
  expect(upload?.with?.['overwrite']).toBe(true);
  expect(text).not.toContain('VERIFY_PLAN_PAYLOAD');
  for (const [name, script] of [
    ['verify-shards', 'verify-stage-transfer.ts'],
    ['verify-end', 'verify-consumers.ts'],
  ] as const) {
    const steps = present(jobs[name], 'jobs[name]').steps;
    const download = steps.findIndex(
      (step) =>
        step.uses?.startsWith('actions/download-artifact@') &&
        step.with?.['name'] === 'verify-plan' &&
        step.with['path'] === '.cache/verify-ci'
    );
    const restore = steps.findIndex((step) => step.run?.includes(script));
    expect(download).toBeGreaterThan(-1);
    expect(download).toBeLessThan(restore);
  }
});

test('artifact transport preserves metadata containing arbitrary masked substrings', () => {
  assertProperty(
    'artifact contents do not rely on GitHub output filtering',
    fc.property(fc.jsonValue(), (value) => {
      const files = { 'context.json': JSON.stringify({ value }) };
      expect(decodePlan(encodePlan(files))).toEqual(files);
    })
  );
});

// regression: release-tool-install-rate-limit
test('mise authenticates tool downloads before starting fixture verification', () => {
  const workflow = readFileSync(
    join(import.meta.dirname, '../../../.github/workflows/verify-full.yml'),
    'utf8'
  );
  expect(workflow).toMatch(
    /GITHUB_TOKEN="\$GH_TOKEN" [^\n]+--install-tools\n[\s\S]*?secrets-run\.ts --fixture -- [^\n]+verify-single-runner\.ts/
  );
});
