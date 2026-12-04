import { describe, expect, test } from 'bun:test';
import type { SubscriptionRow } from '@libs/permissions-shared-ts/access-facts';
import {
  readSubscriptionSnapshot,
  resolveAccessFacts,
} from '@libs/permissions-shared-ts/access-facts';
import { resolvePlanRole } from '@libs/permissions-shared-ts/access-model';
import { ROLE } from '@libs/permissions-shared-ts/permission-catalog';

const NOW = Date.parse('2026-09-21T12:00:00.000Z');
const DAY = 86_400_000;
const GRACES = [0, 7 * DAY] as const;

type Grant = 'none' | 'never' | 'always' | 'through_grace';

const STATUSES: ReadonlyArray<readonly [string | null, Grant]> = [
  ['incomplete', 'never'],
  ['trialing', 'always'],
  ['active', 'always'],
  ['delinquent', 'through_grace'],
  ['ended', 'through_grace'],
  [null, 'none'],
  ['', 'none'],
  ['past_due', 'none'],
  ['ACTIVE', 'none'],
];

const LIVE: ReadonlySet<string | null> = new Set([
  'trialing',
  'active',
  'delinquent',
]);

type PeriodEnd = {
  readonly name: string;
  readonly raw: (grace: number) => string | null;
  readonly ms: (grace: number) => number | null;
  readonly insideGrace: boolean;
};

const iso = (ms: number): string => new Date(ms).toISOString();

function at(
  name: string,
  offset: (grace: number) => number,
  insideGrace: boolean
): PeriodEnd {
  return {
    name,
    raw: (grace) => iso(NOW + offset(grace)),
    ms: (grace) => NOW + offset(grace),
    insideGrace,
  };
}

const PERIOD_ENDS: readonly PeriodEnd[] = [
  { name: 'null', raw: () => null, ms: () => null, insideGrace: false },
  {
    name: 'unparsable',
    raw: () => 'not-a-date',
    ms: () => null,
    insideGrace: false,
  },
  at('far past', () => -365 * DAY, false),
  at('1ms past end+grace', (grace) => -grace - 1, false),
  at('exactly end+grace', (grace) => -grace, true),
  at('1ms inside end+grace', (grace) => -grace + 1, true),
  at('future', () => 30 * DAY, true),
];

const CANCEL_FLAGS: ReadonlyArray<
  readonly [SubscriptionRow['cancel_at_period_end'], boolean]
> = [
  [true, true],
  [1, true],
  [false, false],
  [0, false],
  [null, false],
];

type Case = {
  readonly signedIn: boolean;
  readonly status: readonly [string | null, Grant];
  readonly end: PeriodEnd;
  readonly flag: readonly [SubscriptionRow['cancel_at_period_end'], boolean];
  readonly grace: number;
};

type Status = Case['status'];

function casesOfEnd(signedIn: boolean, status: Status, end: PeriodEnd): Case[] {
  return CANCEL_FLAGS.flatMap((flag) =>
    GRACES.map((grace) => ({ signedIn, status, end, flag, grace }))
  );
}

function casesOfStatus(signedIn: boolean, status: Status): Case[] {
  return PERIOD_ENDS.flatMap((end) => casesOfEnd(signedIn, status, end));
}

function allCases(): Case[] {
  return [false, true].flatMap((signedIn) =>
    STATUSES.flatMap((status) => casesOfStatus(signedIn, status))
  );
}

function expectedLive(grant: Grant, end: PeriodEnd): boolean {
  if (grant === 'always') return true;
  if (grant === 'through_grace') return end.insideGrace;
  return false;
}

function expectedRole(c: Case): string {
  if (!c.signedIn) return ROLE.planGuest;
  return expectedLive(c.status[1], c.end) ? ROLE.planPaid : ROLE.planFree;
}

function label(c: Case): string {
  return [
    c.signedIn ? 'signed-in' : 'signed-out',
    `status=${String(c.status[0])}`,
    `end=${c.end.name}`,
    `cancel=${String(c.flag[0])}`,
    `grace=${String(c.grace)}`,
  ].join(' ');
}

function expectDecodesRow(c: Case): void {
  const snapshot = readSubscriptionSnapshot({
    status: c.status[0],
    current_period_end: c.end.raw(c.grace),
    cancel_at_period_end: c.flag[0],
    confirmed_at: null,
  });
  const expected =
    c.status[1] === 'none'
      ? null
      : {
          status: c.status[0],
          currentPeriodEndMs: c.end.ms(c.grace),
          cancelAtPeriodEnd: c.flag[1],
          verifiedAtMs: null,
        };
  expect<unknown>({ case: label(c), snapshot }).toEqual({
    case: label(c),
    snapshot: expected,
  });
}

function expectFactsAndRole(c: Case): void {
  const planFacts = {
    signedIn: c.signedIn,
    subscription: readSubscriptionSnapshot({
      status: c.status[0],
      current_period_end: c.end.raw(c.grace),
      cancel_at_period_end: c.flag[0],
      confirmed_at: null,
    }),
    nowMs: NOW,
    graceMs: c.grace,
    confirmedAtMs: NOW,
    billingEnabled: true,
  };
  const role = expectedRole(c);
  expect<unknown>({
    case: label(c),
    facts: resolveAccessFacts(planFacts),
    role: resolvePlanRole(planFacts),
  }).toEqual({
    case: label(c),
    facts: {
      auth: c.signedIn ? 'verified' : 'anonymous',
      membership: role === ROLE.planPaid ? 'active' : 'none',
      subscription: c.signedIn && LIVE.has(c.status[0]) ? 'live' : 'none',
      billing: 'on',
    },
    role,
  });
}

describe('membership state space', () => {
  const all = allCases();

  test('covers the full cartesian product', () => {
    expect(all).toHaveLength(
      2 *
        STATUSES.length *
        PERIOD_ENDS.length *
        CANCEL_FLAGS.length *
        GRACES.length
    );
  });

  test('readSubscriptionSnapshot decodes every row', () => {
    for (const c of all) expectDecodesRow(c);
  });

  test('resolveAccessFacts and resolvePlanRole agree with the tables', () => {
    for (const c of all) expectFactsAndRole(c);
  });
});
