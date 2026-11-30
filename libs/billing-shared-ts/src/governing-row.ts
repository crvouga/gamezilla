import type {
  AccessMoment,
  MembershipStanding,
} from '@pkgs/billing-root-shared-ts/precedence';
import {
  governingMembership,
  membershipAccessLapsesAtMs,
  membershipGrantsAccess,
  readMembershipStatus,
} from '@pkgs/billing-root-shared-ts/precedence';

export type StandingColumns = {
  readonly status: string | null;
  readonly current_period_end: string | null;
};

function periodEndMs(value: string | null): number | null {
  if (value === null) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function standingOf(row: StandingColumns): MembershipStanding {
  return {
    status: readMembershipStatus(row.status),
    periodEndMs: periodEndMs(row.current_period_end),
  };
}

export function governingRow<T extends StandingColumns>(
  rows: readonly T[]
): T | null {
  return governingMembership(rows, standingOf);
}

export function rowGrantsMembership(
  row: StandingColumns | null,
  at: AccessMoment
): boolean {
  return row !== null && membershipGrantsAccess(standingOf(row), at);
}

export function rowMembershipLapsesAtMs(
  row: StandingColumns | null,
  at: AccessMoment
): number | null {
  return row === null ? null : membershipAccessLapsesAtMs(standingOf(row), at);
}
