import { describe, expect, test } from 'bun:test';
import type { MembershipStatus } from '@pkgs/billing-root-shared-ts/membership';
import type {
  MembershipReading,
  MembershipStanding,
} from '@pkgs/billing-root-shared-ts/precedence';
import {
  governingMembership,
  membershipAccessLapsesAtMs,
  membershipConfirmation,
  membershipConfirmationChangesAtMs,
  membershipGrantsAccess,
  outranksMembership,
  readMembershipStatus,
} from '@pkgs/billing-root-shared-ts/precedence';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const STATUSES: readonly (MembershipStatus | null)[] = [
  'active',
  'trialing',
  'delinquent',
  'incomplete',
  'ended',
  null,
];

const standing = fc.record({
  status: fc.constantFrom(...STATUSES),
  periodEndMs: fc.option(fc.integer({ min: 0, max: 1_000 }), { nil: null }),
});

const self = (s: MembershipStanding) => s;

const untracked = (s: MembershipStanding): MembershipReading => ({
  ...s,
  verifiedAtMs: null,
});

const reading = fc.record({
  status: fc.constantFrom(...STATUSES),
  periodEndMs: fc.option(fc.integer({ min: 0, max: 1_000 }), { nil: null }),
  verifiedAtMs: fc.option(fc.integer({ min: 0, max: 2_000 }), { nil: null }),
});

describe('governingMembership', () => {
  test('a live membership at one provider outranks an ended one at another', () => {
    const endedLate = { status: 'ended' as const, periodEndMs: 900 };
    const live = { status: 'active' as const, periodEndMs: 100 };
    expect(governingMembership([endedLate, live], self)).toBe(live);
    expect(governingMembership([live, endedLate], self)).toBe(live);
  });

  test('paid outranks a trial, whatever the order', () => {
    const trial = { status: 'trialing' as const, periodEndMs: null };
    const paid = { status: 'active' as const, periodEndMs: null };
    expect(governingMembership([trial, paid], self)).toBe(paid);
    expect(governingMembership([paid, trial], self)).toBe(paid);
  });

  test('none of an empty list', () => {
    expect(governingMembership([], self)).toBeNull();
  });

  test('the answer does not depend on row order, up to full ties', () => {
    assertProperty(
      'the answer does not depend on row order, up to full ties',
      fc.property(
        fc.array(standing, { minLength: 1, maxLength: 6 }),
        (rows) => {
          const forward = governingMembership(rows, self);
          const backward = governingMembership([...rows].reverse(), self);
          expect(forward).toEqual(backward);
        }
      ),
      { numRuns: 1000 }
    );
  });

  test('nothing in the list outranks the answer', () => {
    assertProperty(
      'nothing in the list outranks the answer',
      fc.property(
        fc.array(standing, { minLength: 1, maxLength: 6 }),
        (rows) => {
          const best = governingMembership(rows, self);
          if (best === null) throw new Error('non-empty list');
          for (const row of rows) {
            expect(outranksMembership(row, best)).toBe(false);
          }
        }
      ),
      { numRuns: 1000 }
    );
  });
});

describe('readMembershipStatus', () => {
  test('reads our words and nothing else', () => {
    for (const status of STATUSES) {
      if (status !== null) expect(readMembershipStatus(status)).toBe(status);
    }
    for (const other of ['past_due', 'canceled', '', null, undefined]) {
      expect(readMembershipStatus(other)).toBeNull();
    }
  });
});

describe('membershipGrantsAccess', () => {
  const at = { nowMs: 1_000, graceMs: 100, confirmedAtMs: null };

  test('active and trialing grant whatever the period says', () => {
    for (const status of ['active', 'trialing'] as const) {
      expect(
        membershipGrantsAccess(untracked({ status, periodEndMs: null }), at)
      ).toBe(true);
      expect(
        membershipGrantsAccess(untracked({ status, periodEndMs: 0 }), at)
      ).toBe(true);
    }
  });

  test('delinquent and ended grant until period end plus grace', () => {
    for (const status of ['delinquent', 'ended'] as const) {
      expect(
        membershipGrantsAccess(untracked({ status, periodEndMs: 900 }), at)
      ).toBe(true);
      expect(
        membershipGrantsAccess(untracked({ status, periodEndMs: 899 }), at)
      ).toBe(false);
      expect(
        membershipGrantsAccess(untracked({ status, periodEndMs: null }), at)
      ).toBe(false);
    }
  });

  test('nothing grants once the membership went unconfirmed past grace', () => {
    for (const status of [
      'active',
      'trialing',
      'delinquent',
      'ended',
    ] as const) {
      const standing = untracked({ status, periodEndMs: 1_000 });
      expect(
        membershipGrantsAccess(standing, { ...at, confirmedAtMs: 900 })
      ).toBe(true);
      expect(
        membershipGrantsAccess(standing, { ...at, confirmedAtMs: 899 })
      ).toBe(false);
    }
  });

  test('access lapses at the earlier of period end and confirmation, plus grace', () => {
    expect(
      membershipAccessLapsesAtMs(
        untracked({ status: 'trialing', periodEndMs: 5_000 }),
        { ...at, confirmedAtMs: 950 }
      )
    ).toBe(1_051);
    expect(
      membershipAccessLapsesAtMs(
        untracked({ status: 'ended', periodEndMs: 920 }),
        { ...at, confirmedAtMs: 1_000 }
      )
    ).toBe(1_021);
    expect(
      membershipAccessLapsesAtMs(
        untracked({ status: 'active', periodEndMs: 920 }),
        at
      )
    ).toBeNull();
    expect(
      membershipAccessLapsesAtMs(
        untracked({ status: 'ended', periodEndMs: null }),
        at
      )
    ).toBeNull();
  });

  test('lapse time agrees with the access answer', () => {
    assertProperty(
      'lapse time agrees with the access answer',
      fc.property(
        reading,
        fc.integer({ min: 0, max: 2_000 }),
        fc.option(fc.integer({ min: 0, max: 2_000 }), { nil: null }),
        (s, nowMs, confirmedAtMs) => {
          const moment = { nowMs, graceMs: 100, confirmedAtMs };
          const lapses = membershipAccessLapsesAtMs(s, moment);
          if (lapses === null) return;
          expect(membershipGrantsAccess(s, moment)).toBe(true);
          expect(
            membershipGrantsAccess(s, { ...moment, nowMs: lapses - 1 })
          ).toBe(true);
          expect(membershipGrantsAccess(s, { ...moment, nowMs: lapses })).toBe(
            false
          );
        }
      )
    );
  });

  test('incomplete and unreadable never grant', () => {
    assertProperty(
      'incomplete and unreadable never grant',
      fc.property(reading, (s) => {
        if (s.status !== 'incomplete' && s.status !== null) return;
        expect(membershipGrantsAccess(s, at)).toBe(false);
      })
    );
  });
});

describe('membershipConfirmation', () => {
  const DAY = 86_400_000;
  const grace = { graceMs: 7 * DAY, confirmedAtMs: null };
  const renewing = fc.constantFrom('active' as const, 'trialing' as const);
  const liveReading = fc.record({
    status: renewing,
    periodEndMs: fc.option(fc.integer({ min: 0, max: 60 * DAY }), {
      nil: null,
    }),
    verifiedAtMs: fc.integer({ min: 0, max: 60 * DAY }),
  });
  const membership: MembershipReading = {
    status: 'active',
    periodEndMs: 10 * DAY,
    verifiedAtMs: 2 * DAY,
  };
  const at = (nowMs: number) => ({ ...grace, nowMs });

  test('a short time without a provider reading keeps paid access, a long one stops it', () => {
    expect(membershipConfirmation(membership, at(11 * DAY))).toBe('confirmed');
    expect(membershipGrantsAccess(membership, at(11 * DAY))).toBe(true);
    expect(membershipConfirmation(membership, at(16 * DAY))).toBe('stale');
    expect(membershipGrantsAccess(membership, at(16 * DAY))).toBe(true);
    expect(membershipConfirmation(membership, at(18 * DAY))).toBe('unverified');
    expect(membershipGrantsAccess(membership, at(18 * DAY))).toBe(false);
  });

  test('the next provider reading gives paid access back at once', () => {
    const reread = { ...membership, verifiedAtMs: 18 * DAY };
    expect(membershipConfirmation(reread, at(18 * DAY))).toBe('confirmed');
    expect(membershipGrantsAccess(reread, at(18 * DAY))).toBe(true);
  });

  test('a membership never read is unknown and grants nothing', () => {
    const never = { status: null, periodEndMs: null, verifiedAtMs: null };
    expect(membershipConfirmation(never, at(0))).toBe('unknown');
    expect(membershipGrantsAccess(never, at(0))).toBe(false);
  });

  test('a renewing membership grants exactly while it is not unverified', () => {
    assertProperty(
      'a renewing membership grants exactly while it is not unverified',
      fc.property(
        liveReading,
        fc.integer({ min: 0, max: 90 * DAY }),
        (r, nowMs) => {
          expect(membershipGrantsAccess(r, at(nowMs))).toBe(
            membershipConfirmation(r, at(nowMs)) !== 'unverified'
          );
        }
      )
    );
  });

  test('no provider reading within grace past the last verified moment never revokes', () => {
    assertProperty(
      'no provider reading within grace past the last verified moment never revokes',
      fc.property(
        liveReading,
        fc.integer({ min: 0, max: 7 * DAY }),
        (r, sinceMs) => {
          const through = Math.max(r.verifiedAtMs, r.periodEndMs ?? 0);
          expect(membershipGrantsAccess(r, at(through + sinceMs))).toBe(true);
        }
      )
    );
  });

  test('a provider reading at any moment restores a renewing membership', () => {
    assertProperty(
      'a provider reading at any moment restores a renewing membership',
      fc.property(
        liveReading,
        fc.integer({ min: 0, max: 90 * DAY }),
        (r, nowMs) => {
          const reread = { ...r, verifiedAtMs: nowMs };
          expect(membershipConfirmation(reread, at(nowMs))).toBe('confirmed');
          expect(membershipGrantsAccess(reread, at(nowMs))).toBe(true);
        }
      )
    );
  });

  test('the state changes exactly at the announced moment', () => {
    assertProperty(
      'the state changes exactly at the announced moment',
      fc.property(
        liveReading,
        fc.integer({ min: 0, max: 90 * DAY }),
        (r, nowMs) => {
          const changesAt = membershipConfirmationChangesAtMs(r, at(nowMs));
          if (changesAt === null) {
            expect(membershipConfirmation(r, at(nowMs))).toBe('unverified');
            return;
          }
          expect(membershipConfirmation(r, at(changesAt - 1))).toBe(
            membershipConfirmation(r, at(nowMs))
          );
          expect(membershipConfirmation(r, at(changesAt))).not.toBe(
            membershipConfirmation(r, at(nowMs))
          );
        }
      )
    );
  });

  test('a membership with no recorded reading is treated as verified now', () => {
    assertProperty(
      'a membership with no recorded reading is treated as verified now',
      fc.property(
        renewing,
        fc.option(fc.integer({ min: 0, max: 60 * DAY }), { nil: null }),
        fc.integer({ min: 0, max: 90 * DAY }),
        (status, periodEndMs, nowMs) => {
          const legacy = { status, periodEndMs, verifiedAtMs: null };
          expect(membershipConfirmation(legacy, at(nowMs))).toBe('confirmed');
          expect(membershipGrantsAccess(legacy, at(nowMs))).toBe(true);
        }
      )
    );
  });
});
