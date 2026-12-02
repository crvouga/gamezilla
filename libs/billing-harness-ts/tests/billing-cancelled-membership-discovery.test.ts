import { expect, test } from 'bun:test';
import {
  DELIVER_EVERY_NOTIFICATION,
  SUPPRESS_EVERY_NOTIFICATION,
} from '@pkgs/harness-root-shared-ts/notification-policy';
import { settledOutcome } from './billing-convergence-outcome';
import type { BillingStep } from './billing-convergence-steps';

// regression: billing-cancelled-membership-never-discovered
test('a membership cancelled before the app ever heard of it still earns its grace', async () => {
  const schedule: readonly BillingStep[] = [
    { kind: 'start-checkout' },
    { kind: 'pay-at-provider' },
    { kind: 'cancel-now' },
  ];
  const delivered = await settledOutcome(
    0,
    DELIVER_EVERY_NOTIFICATION,
    schedule
  );
  const silent = await settledOutcome(0, SUPPRESS_EVERY_NOTIFICATION, schedule);
  expect(silent.divergences).toEqual([]);
  expect(silent.effects).toEqual(delivered.effects);
  expect(silent.effects.memberships.map((row) => row.status)).toEqual([
    'ended',
  ]);
  expect(silent.entitled).toBe(delivered.entitled);
});
