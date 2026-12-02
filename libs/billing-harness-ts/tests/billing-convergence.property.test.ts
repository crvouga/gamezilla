import { describe, expect, test } from 'bun:test';
import type { NotificationPolicy } from '@pkgs/harness-root-shared-ts/notification-policy';
import {
  DELIVER_EVERY_NOTIFICATION,
  SUPPRESS_EVERY_NOTIFICATION,
} from '@pkgs/harness-root-shared-ts/notification-policy';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import {
  billingEffects,
  divergences,
  entitled,
  localMemberships,
} from './billing-convergence-reads';
import {
  arbNotificationPolicy,
  arbOutage,
  arbSchedule,
  arbSeed,
  billingPropertyRuns,
} from './billing-convergence-schedules';
import type { BillingStep } from './billing-convergence-steps';
import {
  appReconciles,
  billingStep,
  providerRecovers,
  useNotificationPolicy,
} from './billing-convergence-steps';
import { billingConvergenceSystem } from './billing-convergence-system';

const TIMEOUT_MS = 60_000;

async function settledOutcome(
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

function registerExampleTests(): void {
  test('a membership the provider ended is ended locally once the app asks, with every notification suppressed', async () => {
    const outcome = await settledOutcome(1, SUPPRESS_EVERY_NOTIFICATION, [
      { kind: 'start-checkout' },
      { kind: 'pay-at-provider' },
      { kind: 'app-asks' },
      { kind: 'cancel-now' },
    ]);
    expect(outcome.divergences).toEqual([]);
    expect(outcome.effects.memberships.map((row) => row.status)).toEqual([
      'ended',
    ]);
  });

  test('a payment never recorded locally, whose checkout never returned, is found once the app asks', async () => {
    const outcome = await settledOutcome(2, SUPPRESS_EVERY_NOTIFICATION, [
      { kind: 'start-checkout' },
      { kind: 'pay-at-provider' },
    ]);
    expect(outcome.divergences).toEqual([]);
    expect(outcome.effects.memberships.map((row) => row.status)).toEqual([
      'trialing',
    ]);
    expect(outcome.entitled).toBe(true);
  });

  test('a membership cancelled before the app ever heard of it still earns its grace', async () => {
    // regression: billing-cancelled-membership-never-discovered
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
    const silent = await settledOutcome(
      0,
      SUPPRESS_EVERY_NOTIFICATION,
      schedule
    );
    expect(silent.divergences).toEqual([]);
    expect(silent.effects).toEqual(delivered.effects);
    expect(silent.effects.memberships.map((row) => row.status)).toEqual([
      'ended',
    ]);
    expect(silent.entitled).toBe(delivered.entitled);
  });
}

function registerReconciliationProperties(): void {
  test(
    'after reconciliation the local membership equals what the provider reports',
    async () => {
      await assertProperty(
        'billing-convergence-without-notifications',
        fc.asyncProperty(arbSeed, arbSchedule, async (seed, schedule) => {
          const outcome = await settledOutcome(
            seed,
            SUPPRESS_EVERY_NOTIFICATION,
            schedule
          );
          expect(outcome.divergences).toEqual([]);
        }),
        billingPropertyRuns()
      );
    },
    TIMEOUT_MS
  );

  test(
    'reconciling again adds no effect',
    async () => {
      await assertProperty(
        'billing-reconciliation-idempotent',
        fc.asyncProperty(
          arbSeed,
          arbSchedule,
          fc.integer({ min: 1, max: 3 }),
          async (seed, schedule, again) => {
            await using run = await billingConvergenceSystem.run({ seed });
            await run.apply(useNotificationPolicy, SUPPRESS_EVERY_NOTIFICATION);
            for (const step of schedule) await run.apply(billingStep, step);
            await run.apply(providerRecovers);
            await run.apply(appReconciles);
            const settled = await run.read(billingEffects);
            for (let i = 0; i < again; i += 1) {
              await run.apply(appReconciles);
              await run.apply(billingStep, { kind: 'return-from-checkout' });
            }
            expect(await run.read(billingEffects)).toEqual(settled);
          }
        ),
        billingPropertyRuns()
      );
    },
    TIMEOUT_MS
  );
}

function registerOutageProperty(): void {
  test(
    'a provider outage neither grants nor revokes a membership',
    async () => {
      await assertProperty(
        'billing-outage-safety',
        fc.asyncProperty(
          arbSeed,
          arbSchedule,
          arbOutage,
          fc.constantFrom<BillingStep>(
            { kind: 'cancel-now' },
            { kind: 'cancel-at-period-end' },
            { kind: 'resume' },
            { kind: 'pay-at-provider' }
          ),
          async (seed, schedule, outage, meanwhile) => {
            await using run = await billingConvergenceSystem.run({ seed });
            await run.apply(useNotificationPolicy, SUPPRESS_EVERY_NOTIFICATION);
            for (const step of schedule) await run.apply(billingStep, step);
            await run.apply(providerRecovers);
            await run.apply(appReconciles);
            const before = await run.read(localMemberships);
            const access = await run.read(entitled);
            await run.apply(billingStep, {
              kind: 'provider-fault',
              fault: outage,
            });
            await run.apply(billingStep, meanwhile);
            const answered = await run.read((world) => world.answers.length);
            await run.apply(billingStep, { kind: 'app-asks' });
            await run.apply(billingStep, { kind: 'return-from-checkout' });
            const answers = await run.read((world) =>
              world.answers.slice(answered)
            );
            expect(answers.every((status) => status === 503)).toBe(true);
            expect(await run.read(localMemberships)).toEqual(before);
            expect(await run.read(entitled)).toBe(access);
          }
        ),
        billingPropertyRuns()
      );
    },
    TIMEOUT_MS
  );
}

function registerNotificationProperties(): void {
  test(
    'the business outcome is the same whether notifications arrive, fail or never come',
    async () => {
      await assertProperty(
        'billing-notification-independence',
        fc.asyncProperty(
          arbSeed,
          arbSchedule,
          arbNotificationPolicy,
          async (seed, schedule, policy) => {
            const delivered = await settledOutcome(
              seed,
              DELIVER_EVERY_NOTIFICATION,
              schedule
            );
            const faulted = await settledOutcome(seed, policy, schedule);
            expect(faulted.divergences).toEqual([]);
            expect(faulted.effects).toEqual(delivered.effects);
            expect(faulted.entitled).toBe(delivered.entitled);
          }
        ),
        billingPropertyRuns()
      );
    },
    TIMEOUT_MS
  );

  test(
    'the same seed, schedule and notification policy give the same result',
    async () => {
      await assertProperty(
        'billing-convergence-determinism',
        fc.asyncProperty(
          arbSeed,
          arbSchedule,
          arbNotificationPolicy,
          async (seed, schedule, policy) => {
            expect(await settledOutcome(seed, policy, schedule)).toEqual(
              await settledOutcome(seed, policy, schedule)
            );
          }
        ),
        billingPropertyRuns()
      );
    },
    TIMEOUT_MS
  );
}

describe('billing converges without any notification', () => {
  registerExampleTests();
  registerReconciliationProperties();
  registerOutageProperty();
  registerNotificationProperties();
});
