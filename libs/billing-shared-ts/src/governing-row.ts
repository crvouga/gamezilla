import type {
  AccessMoment,
  MembershipConfirmation,
  MembershipReading,
  MembershipStanding,
} from '@pkgs/billing-root-shared-ts/precedence';
import {
  governingMembership,
  membershipAccessLapsesAtMs,
  membershipConfirmation,
  membershipConfirmationChangesAtMs,
  membershipGrantsAccess,
  readMembershipStatus,
} from '@pkgs/billing-root-shared-ts/precedence';

export type RankColumns = {
  readonly status: string | null;
  readonly current_period_end: string | null;
};

export type StandingColumns = RankColumns & {
  readonly confirmed_at: string | null;
};

function timestampMs(value: string | null): number | null {
  if (value === null) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function standingOf(row: RankColumns): MembershipStanding {
  return {
    status: readMembershipStatus(row.status),
    periodEndMs: timestampMs(row.current_period_end),
  };
}

function readingOf(row: StandingColumns): MembershipReading {
  return {
    status: readMembershipStatus(row.status),
    periodEndMs: timestampMs(row.current_period_end),
    verifiedAtMs: timestampMs(row.confirmed_at),
  };
}

export function governingRow<T extends RankColumns>(
  rows: readonly T[]
): T | null {
  return governingMembership(rows, standingOf);
}

export function rowGrantsMembership(
  row: StandingColumns | null,
  at: AccessMoment
): boolean {
  return row !== null && membershipGrantsAccess(readingOf(row), at);
}

export function rowMembershipLapsesAtMs(
  row: StandingColumns | null,
  at: AccessMoment
): number | null {
  return row === null ? null : membershipAccessLapsesAtMs(readingOf(row), at);
}

export function rowMembershipConfirmation(
  row: StandingColumns | null,
  at: AccessMoment
): MembershipConfirmation {
  return row === null ? 'unknown' : membershipConfirmation(readingOf(row), at);
}

export function rowConfirmationChangesAtMs(
  row: StandingColumns | null,
  at: AccessMoment
): number | null {
  return row === null
    ? null
    : membershipConfirmationChangesAtMs(readingOf(row), at);
}
