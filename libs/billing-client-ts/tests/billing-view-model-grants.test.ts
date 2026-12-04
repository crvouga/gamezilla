import { describe, expect, test } from 'bun:test';
import type { BillingViewInput } from '@libs/billing-client-ts/billing-view-model';
import { buildBillingView } from '@libs/billing-client-ts/billing-view-model';
import type { MembershipRow } from '@libs/billing-shared-ts/membership-row';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { DAY, NOW, UNLOCK_LABEL } from './billing-matrix';

const FC = { numRuns: 300, seed: 424_242 } as const;
const arbRow: fc.Arbitrary<MembershipRow | null> = fc.option(
  fc.record({
    status: fc.option(
      fc.oneof(
        fc.constantFrom(
          'incomplete',
          'trialing',
          'active',
          'delinquent',
          'ended',
          'past_due',
          ''
        ),
        fc.string()
      ),
      { nil: null }
    ),
    price_key: fc.option(
      fc.constantFrom('subscription_monthly', 'subscription_yearly', 'legacy'),
      { nil: null }
    ),
    current_period_end: fc.option(
      fc.oneof(
        fc
          .integer({ min: NOW - 400 * DAY, max: NOW + 400 * DAY })
          .map((ms) => new Date(ms).toISOString()),
        fc.string()
      ),
      { nil: null }
    ),
    cancel_at_period_end: fc.option(fc.constantFrom(0, 1, true, false), {
      nil: null,
    }),
    confirmed_at: fc.option(
      fc
        .integer({ min: NOW - 400 * DAY, max: NOW + 400 * DAY })
        .map((ms) => new Date(ms).toISOString()),
      { nil: null }
    ),
    credit_cents: fc.option(
      fc.oneof(
        fc.integer({ min: -1_000_000, max: 1_000_000 }),
        fc.constantFrom('5300', '-4', 'nope', '')
      ),
      { nil: null }
    ),
  }),
  { nil: null }
);

const arbInput: fc.Arbitrary<BillingViewInput> = fc.record({
  canView: fc.boolean(),
  canSubscribe: fc.boolean(),
  canManage: fc.boolean(),
  subscribeUnlockLabel: fc.option(fc.constant(UNLOCK_LABEL), { nil: null }),
  hasCustomer: fc.boolean(),
  row: arbRow,
  nowMs: fc.constant(NOW),
  graceMs: fc.constantFrom(0, 7 * DAY),
  confirmedAtMs: fc.option(fc.constantFrom(NOW, NOW - 8 * DAY), { nil: null }),
  online: fc.boolean(),
  loading: fc.boolean(),
  checkoutReturnedAtMs: fc.option(
    fc.constantFrom(NOW, NOW - 60_000, NOW - 10 * 60_000),
    { nil: null }
  ),
});

describe('billing view: which grants show and offer', () => {
  test('without the manage grant no membership is shown or managed', () => {
    assertProperty(
      'without the manage grant no membership is shown or managed',
      fc.property(arbInput, (input) => {
        const view = buildBillingView({ ...input, canManage: false });
        expect(view.state).toBe('none');
        expect(view.tier).toBe('free');
        expect(view.manage).toBe(false);
        expect(view.creditCents).toBe(0);
      }),
      FC
    );
  });

  test('a denied subscribe offers its unlock, and only then', () => {
    assertProperty(
      'a denied subscribe offers its unlock, and only then',
      fc.property(arbInput, (input) => {
        const view = buildBillingView(input);
        if (view.primary !== 'unlock') return;
        expect(input.canSubscribe).toBe(false);
        expect(view.unlockLabel).toBe(input.subscribeUnlockLabel);
      }),
      FC
    );
  });

  test('billing off offers nothing', () => {
    assertProperty(
      'billing off offers nothing',
      fc.property(arbInput, (input) => {
        const view = buildBillingView({ ...input, canView: false });
        expect(view.primary).toBe('none');
        expect(view.manage).toBe(false);
        expect(view.showPricing).toBe(false);
        expect(view.notice).toBe('unavailable');
      }),
      FC
    );
  });

  test('checkout needs the subscribe grant, the portal the manage grant', () => {
    assertProperty(
      'checkout needs the subscribe grant, the portal the manage grant',
      fc.property(arbInput, (input) => {
        const view = buildBillingView(input);
        if (view.primary === 'subscribe') expect(input.canSubscribe).toBe(true);
        if (view.manage) {
          expect(input.canManage && input.hasCustomer).toBe(true);
        }
      }),
      FC
    );
  });
});

describe('billing view: membership states', () => {
  test('a live membership is never offered a second checkout', () => {
    assertProperty(
      'a live membership is never offered a second checkout',
      fc.property(arbInput, (input) => {
        const view = buildBillingView(input);
        const live = ['trialing', 'active', 'canceling', 'delinquent'];
        if (live.includes(view.state)) expect(view.primary).toBe('none');
      }),
      FC
    );
  });

  test('a paying member is offered a checkout only once their membership ended', () => {
    assertProperty(
      'a paying member is offered a checkout only once their membership ended',
      fc.property(arbInput, (input) => {
        const view = buildBillingView(input);
        if (view.tier === 'paid' && view.primary !== 'none') {
          expect(view.state).toBe('ended');
        }
      }),
      FC
    );
  });

  test('an ended membership may always start again', () => {
    assertProperty(
      'an ended membership may always start again',
      fc.property(arbInput, (input) => {
        const view = buildBillingView(input);
        const confirmingCheckout = view.notice === 'confirming';
        if (
          view.state !== 'ended' ||
          !input.canView ||
          !input.canSubscribe ||
          confirmingCheckout
        ) {
          return;
        }
        expect(view.primary).toBe('subscribe');
      }),
      FC
    );
  });
});

describe('billing view: failed payments and unreadable statuses', () => {
  test('a failed payment always shows the notice and never a checkout', () => {
    assertProperty(
      'a failed payment always shows the notice and never a checkout',
      fc.property(arbInput, (input) => {
        const view = buildBillingView(input);
        if (view.state !== 'delinquent') return;
        expect(view.primary).toBe('none');
        expect(view.notice).toBe(input.canView ? 'delinquent' : 'unavailable');
      }),
      FC
    );
  });

  test('an unreadable status reads as no membership', () => {
    assertProperty(
      'an unreadable status reads as no membership',
      fc.property(arbInput, (input) => {
        const view = buildBillingView(input);
        const known = [
          'incomplete',
          'trialing',
          'active',
          'delinquent',
          'ended',
        ];
        if (!known.includes(input.row?.status ?? '')) {
          const unknownYet =
            input.loading && input.canManage && input.row === null;
          expect(view.state).toBe(unknownYet ? 'loading' : 'none');
          expect(view.periodEndMs).toBeNull();
          expect(view.priceKey).toBeNull();
        }
      }),
      FC
    );
  });

  test('days left is never negative and only with a future end', () => {
    assertProperty(
      'days left is never negative and only with a future end',
      fc.property(arbInput, (input) => {
        const view = buildBillingView(input);
        if (view.daysLeft === null) return;
        expect(view.daysLeft).toBeGreaterThanOrEqual(0);
        expect(view.periodEndMs).not.toBeNull();
        expect(view.periodEndMs ?? 0).toBeGreaterThanOrEqual(input.nowMs);
      }),
      FC
    );
  });
});
