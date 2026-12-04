import { describe, expect, test } from 'bun:test';
import type { BillingViewInput } from '@libs/billing-client-ts/billing-view-model';
import {
  buildBillingView,
  formatMinorUnits,
  summarizeOffer,
} from '@libs/billing-client-ts/billing-view-model';
import type { MembershipRow } from '@libs/billing-shared-ts/membership-row';
import { PLUS_MEMBERSHIP_OFFER } from '@libs/billing-shared-ts/plus-membership-offer';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import type { RowKind } from './billing-matrix';
import {
  DAY,
  inputFor,
  NOW,
  PAST_END,
  ROW_KIND_LIST,
  row,
  UNLOCK_LABEL,
} from './billing-matrix';

const KINDS: readonly RowKind[] = ROW_KIND_LIST;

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
describe('offer summary', () => {
  test('prices come from the offer, with the yearly saving', () => {
    const [monthly, yearly] = summarizeOffer(PLUS_MEMBERSHIP_OFFER);
    expect(monthly).toMatchObject({
      key: 'subscription_monthly',
      unitAmount: 700,
      savingsPercent: null,
      trialDays: 7,
    });
    expect(yearly).toMatchObject({
      key: 'subscription_yearly',
      unitAmount: 6000,
      perMonthAmount: 500,
      savingsPercent: 29,
    });
  });

  test('minor units format per currency', () => {
    expect(formatMinorUnits(700, 'usd', 'en-US')).toBe('$7.00');
    expect(formatMinorUnits(1050, 'jpy', 'en-US')).toBe('¥1,050');
  });
});

describe('billing view: asking the payment provider', () => {
  const ASKING: ReadonlySet<RowKind> = new Set<RowKind>([
    'none',
    'incomplete',
    'ended',
  ]);

  for (const kind of KINDS) {
    test(`a signed-in account with ${kind} ${ASKING.has(kind) ? 'asks' : 'does not ask'}`, () => {
      const view = buildBillingView(inputFor('account', kind, true, true));
      expect(view.askProvider).toBe(ASKING.has(kind));
    });
  }

  test('a person who may not manage billing never asks', () => {
    expect(
      buildBillingView(inputFor('guest', 'none', true, false)).askProvider
    ).toBe(false);
  });

  test('billing switched off never asks', () => {
    expect(
      buildBillingView(inputFor('account', 'none', false, true)).askProvider
    ).toBe(false);
  });

  test('an offline person waits until the connection is back', () => {
    const input = inputFor('account', 'none', true, true);
    expect(buildBillingView({ ...input, online: false }).askProvider).toBe(
      false
    );
  });

  test('a membership still loading from the local database waits', () => {
    const input = inputFor('account', 'none', true, true);
    expect(
      buildBillingView({ ...input, row: null, loading: true }).askProvider
    ).toBe(false);
  });
});

describe('billing view: a membership the payment provider could not confirm', () => {
  const unconfirmedFor = (sinceEndMs: number): BillingViewInput => ({
    ...inputFor('account', 'active', true, true),
    graceMs: 7 * DAY,
    nowMs: Date.parse(PAST_END) + sinceEndMs,
    confirmedAtMs: Date.parse(PAST_END) + sinceEndMs,
    row: { ...row('active', false, PAST_END), confirmed_at: PAST_END },
  });

  test('a day past the period end it is still confirmed and says nothing', () => {
    const view = buildBillingView(unconfirmedFor(DAY));
    expect(view.tier).toBe('paid');
    expect(view.notice).toBeNull();
    expect(view.askProvider).toBe(false);
  });

  test('within grace it stays paid, says it could not be confirmed and asks again', () => {
    const view = buildBillingView(unconfirmedFor(6 * DAY));
    expect(view.tier).toBe('paid');
    expect(view.notice).toBe('unverified');
    expect(view.askProvider).toBe(true);
    expect(view.checkAgain).toBe(true);
    expect(view.primary).toBe('none');
  });

  test('past grace it is free, keeps the membership and never offers a second checkout', () => {
    const view = buildBillingView(unconfirmedFor(8 * DAY));
    expect(view.tier).toBe('free');
    expect(view.state).toBe('active');
    expect(view.notice).toBe('unverified');
    expect(view.primary).toBe('none');
    expect(view.checkAgain).toBe(true);
  });

  test('a fresh confirmation makes it paid with no notice at once', () => {
    const lapsed = unconfirmedFor(8 * DAY);
    const reconfirmed = buildBillingView({
      ...lapsed,
      row: {
        ...row('active', false, PAST_END),
        confirmed_at: new Date(lapsed.nowMs).toISOString(),
      },
    });
    expect(reconfirmed.tier).toBe('paid');
    expect(reconfirmed.notice).toBeNull();
  });

  test('the notice never shows for a membership that is not live', () => {
    assertProperty(
      'the notice never shows for a membership that is not live',
      fc.property(arbInput, (input) => {
        const view = buildBillingView(input);
        if (view.notice !== 'unverified') return;
        expect(['active', 'trialing', 'canceling']).toContain(view.state);
        expect(view.primary).toBe('none');
      }),
      FC
    );
  });
});
