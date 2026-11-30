import type { MembershipStatus } from './membership';

export type MembershipStanding = {
  readonly status: MembershipStatus | null;
  readonly periodEndMs: number | null;
};

const RANK: Readonly<Record<MembershipStatus, number>> = {
  active: 4,
  trialing: 3,
  delinquent: 2,
  incomplete: 1,
  ended: 0,
};

function rank(standing: MembershipStanding): number {
  return standing.status === null ? -1 : RANK[standing.status];
}

export function outranksMembership(
  a: MembershipStanding,
  b: MembershipStanding
): boolean {
  const byRank = rank(a) - rank(b);
  if (byRank !== 0) return byRank > 0;
  return (
    (a.periodEndMs ?? Number.NEGATIVE_INFINITY) >
    (b.periodEndMs ?? Number.NEGATIVE_INFINITY)
  );
}

export function governingMembership<T>(
  items: readonly T[],
  standingOf: (item: T) => MembershipStanding
): T | null {
  let best: T | null = null;
  let bestStanding: MembershipStanding | null = null;
  for (const item of items) {
    const standing = standingOf(item);
    if (bestStanding === null || outranksMembership(standing, bestStanding)) {
      best = item;
      bestStanding = standing;
    }
  }
  return best;
}

export function isMembershipLive(status: MembershipStatus | null): boolean {
  return (
    status === 'active' || status === 'trialing' || status === 'delinquent'
  );
}

export type AccessMoment = {
  readonly nowMs: number;
  readonly graceMs: number;
  readonly confirmedAtMs: number | null;
};

export function paidAccessEndsAtMs(
  periodEndMs: number,
  graceMs: number
): number {
  return periodEndMs + graceMs;
}

function accessRunsOutAtMs(
  standing: MembershipStanding,
  at: AccessMoment
): number | null {
  const unconfirmedAfter =
    at.confirmedAtMs === null ? null : at.confirmedAtMs + at.graceMs;
  const live = standing.status === 'active' || standing.status === 'trialing';
  const periodAfter =
    live || standing.periodEndMs === null
      ? null
      : paidAccessEndsAtMs(standing.periodEndMs, at.graceMs);
  if (unconfirmedAfter === null) return periodAfter;
  if (periodAfter === null) return unconfirmedAfter;
  return Math.min(unconfirmedAfter, periodAfter);
}

export function membershipGrantsAccess(
  standing: MembershipStanding,
  at: AccessMoment
): boolean {
  if (standing.status === null || standing.status === 'incomplete') {
    return false;
  }
  const live = standing.status === 'active' || standing.status === 'trialing';
  if (!live && standing.periodEndMs === null) return false;
  const runsOut = accessRunsOutAtMs(standing, at);
  return runsOut === null || at.nowMs <= runsOut;
}

export function membershipAccessLapsesAtMs(
  standing: MembershipStanding,
  at: AccessMoment
): number | null {
  if (!membershipGrantsAccess(standing, at)) return null;
  const runsOut = accessRunsOutAtMs(standing, at);
  return runsOut === null ? null : runsOut + 1;
}

const STATUSES: ReadonlySet<string> = new Set<MembershipStatus>(
  Object.keys(RANK) as MembershipStatus[]
);

export function readMembershipStatus(
  value: string | null | undefined
): MembershipStatus | null {
  return typeof value === 'string' && STATUSES.has(value)
    ? (value as MembershipStatus)
    : null;
}
