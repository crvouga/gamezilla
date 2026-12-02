import { expect, test } from 'bun:test';
import { SUPPRESS_EVERY_NOTIFICATION } from '@pkgs/harness-root-shared-ts/notification-policy';
import { entitled, localMemberships } from './billing-convergence-reads';
import {
  appReconciles,
  billingStep,
  providerRecovers,
  useNotificationPolicy,
} from './billing-convergence-steps';
import { billingConvergenceSystem } from './billing-convergence-system';

// regression: billing-harness-outage-window-ignores-advanced-provider-clock
test('an outage injected after the provider clock advanced still answers 503 for its whole window', async () => {
  await using run = await billingConvergenceSystem.run({ seed: 1 });
  await run.apply(useNotificationPolicy, SUPPRESS_EVERY_NOTIFICATION);
  await run.apply(billingStep, { kind: 'start-checkout' });
  await run.apply(billingStep, { kind: 'pay-at-provider' });
  await run.apply(billingStep, { kind: 'period-ends' });
  await run.apply(providerRecovers);
  await run.apply(appReconciles);
  const before = await run.read(localMemberships);
  const access = await run.read(entitled);
  await run.apply(billingStep, {
    kind: 'provider-fault',
    fault: { kind: 'unavailable', forMs: 1000 },
  });
  await run.apply(billingStep, { kind: 'cancel-now' });
  const answered = await run.read((world) => world.answers.length);
  await run.apply(billingStep, { kind: 'app-asks' });
  expect(await run.read((world) => world.answers.slice(answered))).toEqual([
    503,
  ]);
  expect(await run.read(localMemberships)).toEqual(before);
  expect(await run.read(entitled)).toBe(access);
});
