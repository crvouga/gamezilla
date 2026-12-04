import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { workflowJobs } from './workflow-jobs.ts';

const jobs = workflowJobs('deploy.yml');

// regression: release-version-id-masked-output
test('the uploaded version id reaches promotion as an artifact, never as a job output', () => {
  const build = present(jobs['release-build'], "jobs['release-build']");
  expect(Object.keys(build.outputs ?? {})).toEqual(['mode']);
  const handOver = build.steps.find((step) =>
    step.name?.startsWith('Hand the')
  );
  expect(handOver?.uses).toMatch(/^actions\/upload-artifact@/);
  const promote = present(jobs['release-promote'], "jobs['release-promote']");
  const fetched = promote.steps.findIndex((step) =>
    step.uses?.startsWith('actions/download-artifact@')
  );
  const switched = promote.steps.findIndex((step) =>
    step.name?.startsWith('Switch traffic')
  );
  expect(fetched).toBeGreaterThanOrEqual(0);
  expect(fetched).toBeLessThan(switched);
  expect(promote.steps[switched]?.env?.['VERSION_ID']).toBeUndefined();
});
