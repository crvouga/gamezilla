import type { HarnessBillingFault } from '@libs/harness-ts/billing';
import type {
  NotificationFault,
  NotificationPolicy,
} from '@pkgs/harness-root-shared-ts/notification-policy';
import { propertyNumRuns } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import type { BillingStep } from './billing-convergence-steps';

const HOUR_MS = 60 * 60 * 1000;

export function billingPropertyRuns(): { readonly numRuns: number } {
  return { numRuns: Math.max(1, Math.floor(propertyNumRuns() / 4)) };
}

export const arbOutage: fc.Arbitrary<HarnessBillingFault> = fc.record({
  kind: fc.constantFrom('unavailable' as const, 'rate-limited' as const),
  forMs: fc.integer({ min: 1000, max: 6 * HOUR_MS }),
});

const arbProviderFault: fc.Arbitrary<HarnessBillingFault> = fc.oneof(
  arbOutage,
  fc.record({
    kind: fc.constant('response-lost' as const),
    forMs: fc.integer({ min: 1000, max: 6 * HOUR_MS }),
  })
);

const arbStep: fc.Arbitrary<BillingStep> = fc.oneof(
  fc.constantFrom<BillingStep>(
    { kind: 'start-checkout' },
    { kind: 'pay-at-provider' },
    { kind: 'return-from-checkout' },
    { kind: 'app-asks' },
    { kind: 'cancel-now' },
    { kind: 'cancel-at-period-end' },
    { kind: 'resume' },
    { kind: 'period-ends' }
  ),
  arbProviderFault.map((fault) => ({ kind: 'provider-fault' as const, fault })),
  fc
    .integer({ min: 1000, max: 6 * HOUR_MS })
    .map((ms) => ({ kind: 'time-passes' as const, ms }))
);

export const arbSchedule: fc.Arbitrary<readonly BillingStep[]> = fc
  .record({
    redirectReturns: fc.boolean(),
    steps: fc.array(arbStep, { maxLength: 8 }),
  })
  .map(({ redirectReturns, steps }) => [
    { kind: 'start-checkout' },
    { kind: 'pay-at-provider' },
    ...(redirectReturns ? [{ kind: 'return-from-checkout' as const }] : []),
    ...steps,
  ]);

export const arbNotificationFault: fc.Arbitrary<NotificationFault> = fc.oneof(
  fc.constant({ kind: 'deliver' as const }),
  fc.constant({ kind: 'suppress' as const }),
  fc
    .double({ min: 0, max: 1, noNaN: true })
    .map((probability) => ({ kind: 'drop' as const, probability })),
  fc
    .integer({ min: 2, max: 3 })
    .map((copies) => ({ kind: 'duplicate' as const, copies })),
  fc
    .integer({ min: 0, max: HOUR_MS })
    .map((ms) => ({ kind: 'delay' as const, ms })),
  fc
    .integer({ min: 0, max: HOUR_MS })
    .map((windowMs) => ({ kind: 'reorder' as const, windowMs })),
  fc
    .constantFrom('wrong-endpoint' as const, 'wrong-secret' as const)
    .map((route) => ({ kind: 'misconfigure-endpoint' as const, route }))
);

export const arbNotificationPolicy: fc.Arbitrary<NotificationPolicy> =
  fc.record({
    seed: fc.integer({ min: 1, max: 1_000_000 }),
    fault: arbNotificationFault,
  });

export const arbSeed = fc.integer({ min: 1, max: 1_000_000 });
