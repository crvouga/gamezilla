import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { failureIssueTitle } from './ci-failure-issue';
import {
  formatWorkflowMarkdown,
  jobVerdicts,
  redJobs,
} from './ci-workflow-alert';

// regression: release-red-for-days-unnoticed
test.each([
  ['health.yml', 'health-verdict'],
  ['verify-nightly.yml', 'verify-nightly-end'],
])('%s files its failure issue after every job', (file, jobName) => {
  const { jobs } = workflow(file);
  const job = jobs[jobName];
  expect(job).toBeDefined();
  const needs = [job?.needs ?? []].flat();
  expect([...needs].sort()).toEqual(
    Object.keys(jobs)
      .filter((name) => name !== jobName && !OUTSIDE_VERDICT.has(name))
      .sort()
  );
  expect(job?.permissions?.['issues']).toBe('write');
  expect(runs(job)).toMatch(/ci-workflow-alert\.ts|verify-nightly-verdict\.ts/);
});

/** Jobs that are not about `main`'s release health: rehearsals and housekeeping. */
const OUTSIDE_VERDICT = new Set(['health-cleanup']);

