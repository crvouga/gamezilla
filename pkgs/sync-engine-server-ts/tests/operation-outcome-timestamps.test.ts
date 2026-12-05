import { expect, test } from 'bun:test';
import { operationOutcomeQuery } from '@pkgs/sync-engine-results-shared-ts/operation-query';
import { withFrameworkRunners } from '../src/operation-query-runner';

test('the operation outcome exposes a billing handoff with PostgreSQL timestamps', async () => {
  const accepted = new Date('2025-01-01T00:00:00.000Z');
  const expires = new Date('2025-01-01T00:05:00.000Z');
  const row = {
    status: 'needs_action',
    attempts: 1,
    accepted_at: accepted,
    next_attempt_at: null,
    completed_at: accepted,
    reason: null,
    result: null,
    action: 'https://checkout.example/session',
    action_expires_at: expires,
    action_device_id: 'device',
    error_code: null,
    error_message: null,
  };
  const runner = withFrameworkRunners({})[operationOutcomeQuery.name];
  const outcome = await runner?.run?.(
    {
      db: { query: async () => [row] },
      env: {
        actorId: 'actor',
        deviceId: 'device',
        accountId: 'account',
        isAnon: false,
        now: () => accepted,
      },
    },
    { mutationId: 'checkout' }
  );
  expect(outcome).toMatchObject({
    acceptedAtMs: accepted.getTime(),
    completedAtMs: accepted.getTime(),
    action: {
      kind: 'open_url',
      url: row.action,
      expiresAtMs: expires.getTime(),
    },
  });
});
