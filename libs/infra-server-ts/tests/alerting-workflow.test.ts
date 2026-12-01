// @io-wall-ok
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Job = {
  needs?: string | string[];
  if?: string;
  concurrency?: { group: string; 'cancel-in-progress': boolean };
  steps: { run?: string }[];
};

function jobs(name: string): Record<string, Job> {
  const source = readFileSync(
    join(import.meta.dir, '../../../.github/workflows', name),
    'utf8'
  );
  return (Bun.YAML.parse(source) as { jobs: Record<string, Job> }).jobs;
}

// regression: alerting-bootstrap-never-reconciled
test('Infra applies alerting before production and Health detects drift under the same state lock', () => {
  const infra = jobs('infra.yml');
  const apply = infra['infra-repository-policy']!;
  const drift = jobs('health.yml')['health-repository-policy']!;
  expect(infra['infra-production']!.needs).toContain('infra-repository-policy');
  for (const job of [apply, drift]) {
    expect(job.if).toContain("github.ref == 'refs/heads/main'");
    expect(job.concurrency).toEqual({
      group: 'repository-policy',
      'cancel-in-progress': false,
    });
  }
  expect(
    apply.steps.some((step) => step.run?.includes('#apply:alerting'))
  ).toBe(true);
  expect(
    drift.steps.some((step) => step.run?.includes('#drift:alerting'))
  ).toBe(true);
  expect(drift.steps.some((step) => step.run?.includes('#apply:'))).toBe(false);
});

test('Health detects drift in every stack CI applies without a global stack going unchecked', () => {
  const drift = jobs('health.yml')['health-repository-policy']!;
  const infra = jobs('infra.yml');
  const appliesFleet = Object.values(infra).some((job) =>
    job.steps.some((step) => step.run?.includes('#apply:fleet'))
  );
  expect(appliesFleet).toBe(true);
  expect(drift.steps.some((step) => step.run?.includes('#drift:fleet'))).toBe(
    true
  );
  expect(drift.steps.some((step) => step.run?.includes('#apply:'))).toBe(false);
});
