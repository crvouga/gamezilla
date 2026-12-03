import { describe, expect, test } from 'bun:test';
import type {
  BillingNotice,
  BillingPrimaryAction,
  BillingTier,
  BillingViewInput,
  MembershipState,
} from '@libs/billing-client-ts/billing-view-model';
import {
  buildBillingView,
  formatMinorUnits,
  summarizeOffer,
} from '@libs/billing-client-ts/billing-view-model';
import type { MembershipRow } from '@libs/billing-shared-ts/membership-row';
import { PLUS_MEMBERSHIP_OFFER } from '@libs/billing-shared-ts/plus-membership-offer';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import type { Caller, RowKind } from './billing-matrix';
import {
  CALLERS,
  DAY,
  inputFor,
  MEMBER_KINDS,
  NOW,
  PAST_END,
  PERIOD_END,
  ROW_KINDS,
  row,
  UNLOCK_LABEL,
} from './billing-matrix';

const KINDS = Object.keys(ROW_KINDS) as RowKind[];

const FC = { numRuns: 300, seed: 424_242 } as const;

type Expected = {
  readonly tier: BillingTier;
  readonly state: MembershipState;
  readonly primary: BillingPrimaryAction;
  readonly notice: BillingNotice | null;
};

const ACCOUNT: Record<RowKind, Expected> = {
  none: { tier: 'free', state: 'none', primary: 'subscribe', notice: null },
  incomplete: {
    tier: 'free',
    state: 'incomplete',
    primary: 'subscribe',
    notice: 'incomplete',
  },
  trialing: { tier: 'paid', state: 'trialing', primary: 'none', notice: null },
  active: { tier: 'paid', state: 'active', primary: 'none', notice: null },
  canceling: {
    tier: 'paid',
    state: 'canceling',
    primary: 'none',
    notice: null,
  },
  delinquent: {
    tier: 'paid',
    state: 'delinquent',
    primary: 'none',
    notice: 'delinquent',
  },
  ended: { tier: 'free', state: 'ended', primary: 'subscribe', notice: null },
};

function expected(
  caller: Caller,
  kind: RowKind,
  billingEnabled: boolean
): Expected {
  if (caller === 'guest') {
    return billingEnabled
      ? { tier: 'free', state: 'none', primary: 'unlock', notice: null }
      : { tier: 'free', state: 'none', primary: 'none', notice: 'unavailable' };
  }
  const account = ACCOUNT[kind];
  return billingEnabled
    ? account
    : { ...account, primary: 'none', notice: 'unavailable' };
}

describe('billing view: every caller × row × switch × customer', () => {
  for (const caller of CALLERS) {
    for (const kind of KINDS) {
      for (const enabled of [true, false]) {
        for (const hasCustomer of [true, false]) {
          const name = `${caller} · ${kind} · billing ${enabled ? 'on' : 'off'} · ${hasCustomer ? 'customer' : 'no customer'}`;
          test(name, () => {
            const view = buildBillingView(
              inputFor(caller, kind, enabled, hasCustomer)
            );
            expect({
              tier: view.tier,
              state: view.state,
              primary: view.primary,
              notice: view.notice,
            }).toEqual(expected(caller, kind, enabled));
            expect(view.unlockLabel).toBe(
              view.primary === 'unlock' ? UNLOCK_LABEL : null
            );
            expect(view.manage).toBe(
              enabled && caller === 'account' && hasCustomer
            );
            expect(view.showPricing).toBe(enabled);
          });
        }
      }
    }
  }
});

describe('billing view: grace', () => {
  test('an ended membership stays paid through its grace period', () => {
    const input = inputFor('account', 'ended', true, true);
    expect(buildBillingView({ ...input, graceMs: 4 * DAY }).tier).toBe('paid');
    expect(buildBillingView({ ...input, graceMs: 2 * DAY }).tier).toBe('free');
  });

  test('a member the server has not confirmed for longer than grace reads as free', () => {
    for (const kind of MEMBER_KINDS) {
      const input = {
        ...inputFor('account', kind, true, true),
        graceMs: 7 * DAY,
      };
      expect(
        buildBillingView({ ...input, confirmedAtMs: NOW - 7 * DAY }).tier
      ).toBe('paid');
      expect(
        buildBillingView({ ...input, confirmedAtMs: NOW - 7 * DAY - 1 }).tier
      ).toBe('free');
    }
  });

  test('offline, a screen offering to subscribe says it needs a connection', () => {
    const input = inputFor('account', 'none', true, true);
    const view = buildBillingView({ ...input, online: false });
    expect(view.primary).toBe('subscribe');
    expect(view.notice).toBe('offline');
    expect(
      buildBillingView({
        ...inputFor('account', 'active', true, true),
        online: false,
      }).notice
    ).toBeNull();
  });

  test('an ended membership in grace is paid and offered a new checkout', () => {
    const input = inputFor('account', 'ended', true, true);
    const view = buildBillingView({ ...input, graceMs: 4 * DAY });
    expect(view.tier).toBe('paid');
    expect(view.state).toBe('ended');
    expect(view.primary).toBe('subscribe');
  });

  test('every member row reads as paid', () => {
    for (const kind of MEMBER_KINDS) {
      expect(buildBillingView(inputFor('account', kind, true, true)).tier).toBe(
        'paid'
      );
    }
  });
});

describe('billing view: dates', () => {
  test('a trial counts whole days down to its end', () => {
    const view = buildBillingView(inputFor('account', 'trialing', true, true));
    expect(view.periodEndMs).toBe(Date.parse(PERIOD_END));
    expect(view.daysLeft).toBe(10);
  });

  test('an end in the past has no days left', () => {
    const view = buildBillingView(inputFor('account', 'ended', true, true));
    expect(view.periodEndMs).toBe(Date.parse(PAST_END));
    expect(view.daysLeft).toBeNull();
  });

  test('an incomplete checkout has no date', () => {
    const view = buildBillingView(
      inputFor('account', 'incomplete', true, true)
    );
    expect(view.periodEndMs).toBeNull();
    expect(view.priceKey).toBe('subscription_monthly');
  });

  test('plus credit is the balance in cents, never below nothing', () => {
    const base = inputFor('account', 'active', true, true);
    expect(
      buildBillingView({
        ...base,
        row: { ...row('active'), credit_cents: 5300 },
      }).creditCents
    ).toBe(5300);
    expect(
      buildBillingView({
        ...base,
        row: { ...row('active'), credit_cents: '4600' },
      }).creditCents
    ).toBe(4600);
    expect(
      buildBillingView({ ...base, row: { ...row('active'), credit_cents: -5 } })
        .creditCents
    ).toBe(0);
    expect(
      buildBillingView(inputFor('guest', 'active', true, true)).creditCents
    ).toBe(0);
  });

  test('a trialing row set to cancel reads as canceling', () => {
    const view = buildBillingView({
      ...inputFor('account', 'trialing', true, true),
      row: row('trialing', true),
    });
    expect(view.state).toBe('canceling');
  });
});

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

describe('billing view: properties over arbitrary rows', () => {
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
