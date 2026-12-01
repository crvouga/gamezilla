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

export function isMembershipListed(
  standing: MembershipStanding,
  endedSinceMs: number | null
): boolean {
  if (isMembershipLive(standing.status)) return true;
  return (
    endedSinceMs !== null &&
    standing.status === 'ended' &&
    standing.periodEndMs !== null &&
    standing.periodEndMs >= endedSinceMs
  );
}

export type MembershipReading = MembershipStanding & {
  readonly verifiedAtMs: number | null;
};

export type AccessMoment = {
  readonly nowMs: number;
  readonly graceMs: number;
  readonly confirmedAtMs: number | null;
};

export type MembershipConfirmation =
  | 'unknown'
  | 'confirmed'
  | 'stale'
  | 'unverified';

const DAY_MS = 24 * 60 * 60 * 1000;

export const MEMBERSHIP_CONFIRMATION_FRESH_MS = 2 * DAY_MS;

export function paidAccessEndsAtMs(
  periodEndMs: number,
  graceMs: number
): number {
  return periodEndMs + graceMs;
}

function isRenewing(status: MembershipStatus | null): boolean {
  return status === 'active' || status === 'trialing';
}

function verifiedThroughMs(reading: MembershipReading): number | null {
  if (!isRenewing(reading.status) || reading.verifiedAtMs === null) return null;
  return Math.max(
    reading.verifiedAtMs,
    reading.periodEndMs ?? reading.verifiedAtMs
  );
}

export function membershipConfirmation(
  reading: MembershipReading,
  at: AccessMoment
): MembershipConfirmation {
  if (reading.status === null) return 'unknown';
  const through = verifiedThroughMs(reading);
  if (through === null) return 'confirmed';
  if (at.nowMs > through + at.graceMs) return 'unverified';
  return at.nowMs > through + MEMBERSHIP_CONFIRMATION_FRESH_MS
    ? 'stale'
    : 'confirmed';
}

export function membershipConfirmationChangesAtMs(
  reading: MembershipReading,
  at: AccessMoment
): number | null {
  const through = verifiedThroughMs(reading);
  if (through === null) return null;
  const changes = [
    through + MEMBERSHIP_CONFIRMATION_FRESH_MS + 1,
    through + at.graceMs + 1,
  ].filter((changeMs) => changeMs > at.nowMs);
  return changes.length === 0 ? null : Math.min(...changes);
}

function earliest(times: readonly (number | null)[]): number | null {
  const known = times.filter((time): time is number => time !== null);
  return known.length === 0 ? null : Math.min(...known);
}

function accessRunsOutAtMs(
  reading: MembershipReading,
  at: AccessMoment
): number | null {
  const unsyncedAfter =
    at.confirmedAtMs === null ? null : at.confirmedAtMs + at.graceMs;
  const through = verifiedThroughMs(reading);
  const unverifiedAfter = through === null ? null : through + at.graceMs;
  const periodAfter =
    isRenewing(reading.status) || reading.periodEndMs === null
      ? null
      : paidAccessEndsAtMs(reading.periodEndMs, at.graceMs);
  return earliest([unsyncedAfter, unverifiedAfter, periodAfter]);
}

export function membershipGrantsAccess(
  reading: MembershipReading,
  at: AccessMoment
): boolean {
  if (reading.status === null || reading.status === 'incomplete') {
    return false;
  }
  if (!isRenewing(reading.status) && reading.periodEndMs === null) return false;
  const runsOut = accessRunsOutAtMs(reading, at);
  return runsOut === null || at.nowMs <= runsOut;
}

export function membershipAccessLapsesAtMs(
  reading: MembershipReading,
  at: AccessMoment
): number | null {
  if (!membershipGrantsAccess(reading, at)) return null;
  const runsOut = accessRunsOutAtMs(reading, at);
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
