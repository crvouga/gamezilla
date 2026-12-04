import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { workflowJobs } from './workflow-jobs.ts';

// regression: alerting-bootstrap-never-reconciled
test('Infra applies alerting before production and Health detects drift under the same state lock', () => {
  const infra = workflowJobs('infra.yml');
  const apply = present(
    infra['infra-repository-policy'],
    "infra['infra-repository-policy']"
  );
  const drift = present(
    workflowJobs('health.yml')['health-repository-policy'],
    "jobs('health.yml')['health-repository-policy']"
  );
  expect(
    present(infra['infra-production'], "infra['infra-production']").needs
  ).toContain('infra-repository-policy');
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
  const drift = present(
    workflowJobs('health.yml')['health-repository-policy'],
    "jobs('health.yml')['health-repository-policy']"
  );
  const infra = workflowJobs('infra.yml');
  const appliesFleet = Object.values(infra).some((job) =>
    job.steps.some((step) => step.run?.includes('#apply:fleet'))
  );
  expect(appliesFleet).toBe(true);
  expect(drift.steps.some((step) => step.run?.includes('#drift:fleet'))).toBe(
    true
  );
  expect(drift.steps.some((step) => step.run?.includes('#apply:'))).toBe(false);
});
