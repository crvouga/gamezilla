import { expect, test } from 'bun:test';
import { replayOutcomeOfStoredRow } from '@pkgs/sync-engine-server-ts/stored-replay-verdict';

const DECISION = {
  decision: {
    reason: 'requires_account',
    allowed: false,
    unlockRef: 'matchmaking:use#requires_account',
    policyVersion: '2026-10-23.1',
  },
};

function storedRejectionRow(meta: unknown) {
  return {
    status: 'rejected',
    code: 'requires_account',
    message: 'Permission denied: matchmaking:use',
    meta,
  };
}

// regression: stored-rejection-jsonb-meta-crash
test('a repeated upload reads refusal details Postgres already parsed', () => {
  expect(replayOutcomeOfStoredRow(storedRejectionRow(DECISION))).toEqual({
    status: 'rejected',
    code: 'requires_account',
    message: 'Permission denied: matchmaking:use',
    meta: DECISION,
  });
});

test('a repeated upload reads refusal details stored as text', () => {
  expect(
    replayOutcomeOfStoredRow(storedRejectionRow(JSON.stringify(DECISION)))
  ).toMatchObject({ status: 'rejected', meta: DECISION });
});
