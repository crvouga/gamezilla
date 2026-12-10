import { expect, test } from 'bun:test';
import {
  DELIVER_EVERY_NOTIFICATION,
  type NotificationPolicy,
  SUPPRESS_EVERY_NOTIFICATION,
} from '@pkgs/harness-root-shared-ts/notification-policy';
import { localMemberships } from './billing-convergence-reads';
import {
  billingStep,
  providerRecovers,
  useNotificationPolicy,
} from './billing-convergence-steps';
import { billingConvergenceSystem } from './billing-convergence-system';

async function statusesAfterPaymentWithoutAsking(
  policy: NotificationPolicy
): Promise<readonly string[]> {
  await using run = await billingConvergenceSystem.run({ seed: 3 });
  await run.apply(useNotificationPolicy, policy);
  await run.apply(billingStep, { kind: 'start-checkout' });
  await run.apply(billingStep, { kind: 'pay-at-provider' });
  await run.apply(providerRecovers);
  const rows = await run.read(localMemberships);
  return rows.map((row) => row.status);
}

// regression: billing-convergence-world-lacks-external-events-table
test('a delivered payment notification alone records the membership in the billing world', async () => {
  expect(
    await statusesAfterPaymentWithoutAsking(DELIVER_EVERY_NOTIFICATION)
  ).toEqual(['trialing']);
  expect(
    await statusesAfterPaymentWithoutAsking(SUPPRESS_EVERY_NOTIFICATION)
  ).toEqual([]);
});
