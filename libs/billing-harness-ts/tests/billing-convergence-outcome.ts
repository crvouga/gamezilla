import type { NotificationPolicy } from '@pkgs/harness-root-shared-ts/notification-policy';
import {
  billingEffects,
  divergences,
  entitled,
} from './billing-convergence-reads';
import type { BillingStep } from './billing-convergence-steps';
import {
  appReconciles,
  billingStep,
  providerRecovers,
  useNotificationPolicy,
} from './billing-convergence-steps';
import { billingConvergenceSystem } from './billing-convergence-system';

export async function settledOutcome(
  seed: number,
  policy: NotificationPolicy,
  schedule: readonly BillingStep[]
) {
  await using run = await billingConvergenceSystem.run({ seed });
  await run.apply(useNotificationPolicy, policy);
  for (const step of schedule) await run.apply(billingStep, step);
  await run.apply(providerRecovers);
  await run.apply(appReconciles);
  return {
    divergences: await run.read(divergences),
    effects: await run.read(billingEffects),
    entitled: await run.read(entitled),
    answers: await run.read((world) => [...world.answers]),
    pushes: await run.read((world) => world.pushes.length),
    notifications: await run.read((world) => world.notifications.tally()),
  };
}
