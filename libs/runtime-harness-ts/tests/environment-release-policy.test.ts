import { expect, test } from 'bun:test';
import { readReleasePolicy } from './environment-release-policy';

// regression: release-policy-read-removed-deploy-verify
test('the shipped workflows give a release policy the team can rely on', async () => {
  expect(await readReleasePolicy()).toEqual({
    shipNeedsPassingCheck: true,
    newerProposalReplacesCheck: true,
    releaseCheckIsNotReplaced: true,
    underwayIsNotCancelled: true,
    noUndoOfStartedRelease: true,
  });
});
