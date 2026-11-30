import { expect, test } from 'bun:test';
import {
  checkReplacement,
  preparationOutcome,
  releaseAfterCheck,
  startedReleaseAfterCancel,
} from '@libs/runtime-server-ts/environment-release';
import {
  readPreparationPolicy,
  readReleasePolicy,
} from './environment-release-policy';

// regression: workspace-preparation-warning-policy
// regression: workspace-opening-facts-ignore-run-repair
test('the system setup warning still tells the team and permits opening', async () => {
  expect(preparationOutcome(await readPreparationPolicy())).toBe(
    'told-and-open'
  );
});

// regression: reusable-verifier-inherited-cancellation
test('Release keeps its running check when the shared verifier inherits concurrency', async () => {
  expect(checkReplacement(await readReleasePolicy(), 'release')).toBe('kept');
});

// regression: release-policy-reads-retired-release-check
test('Release ships only changes whose Verify PR check passed', async () => {
  const policy = await readReleasePolicy();
  expect(releaseAfterCheck(policy, 'passed')).toBe('finished');
  expect(releaseAfterCheck(policy, 'failed')).toBe('refused');
  expect(checkReplacement(policy, 'proposal')).toBe('replaced');
});

// regression: release-policy-reads-workflow-concurrency
test('Release keeps a started release and its check when each job owns its concurrency', async () => {
  const policy = await readReleasePolicy();
  expect(checkReplacement(policy, 'release')).toBe('kept');
  expect(startedReleaseAfterCancel(policy)).toBe('unfinished');
});
