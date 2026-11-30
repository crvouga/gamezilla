import type { MembershipStatus } from '@pkgs/billing-root-shared-ts/membership';
import type {
  AccessMoment,
  MembershipStanding,
} from '@pkgs/billing-root-shared-ts/precedence';
import {
  governingMembership,
  isMembershipLive,
  membershipAccessLapsesAtMs,
  membershipGrantsAccess,
  readMembershipStatus,
} from '@pkgs/billing-root-shared-ts/precedence';

import type { Facts } from '@pkgs/permissions-shared-ts/facts';

export type SubscriptionSnapshot = {
  readonly status: MembershipStatus;
  readonly currentPeriodEndMs: number | null;
  readonly cancelAtPeriodEnd: boolean;
};

export type SubscriptionRow = {
  readonly status: string | null;
  readonly current_period_end: string | null;
  readonly cancel_at_period_end: number | boolean | null;
};

export function readSubscriptionSnapshot(
  row: SubscriptionRow | undefined
): SubscriptionSnapshot | null {
  if (row === undefined) return null;
  const status = readMembershipStatus(row.status);
  if (status === null) return null;
  const parsed =
    row.current_period_end === null
      ? Number.NaN
      : Date.parse(row.current_period_end);
  return {
    status,
    currentPeriodEndMs: Number.isFinite(parsed) ? parsed : null,
    cancelAtPeriodEnd:
      row.cancel_at_period_end === true || row.cancel_at_period_end === 1,
  };
}

export function governingSubscription(
  rows: readonly SubscriptionRow[]
): SubscriptionSnapshot | null {
  const snapshots = rows.flatMap((row) => {
    const snapshot = readSubscriptionSnapshot(row);
    return snapshot === null ? [] : [snapshot];
  });
  return governingMembership(snapshots, (snapshot) => ({
    status: snapshot.status,
    periodEndMs: snapshot.currentPeriodEndMs,
  }));
}

export type AccessInputs = {
  readonly signedIn: boolean;
  readonly accountId?: string | null;
  readonly subscription: SubscriptionSnapshot | null;
  readonly nowMs: number;
  readonly graceMs: number;
  readonly confirmedAtMs: number | null;
  readonly billingEnabled: boolean;
};

function standingOf(subscription: SubscriptionSnapshot): MembershipStanding {
  return {
    status: subscription.status,
    periodEndMs: subscription.currentPeriodEndMs,
  };
}

function momentOf(inputs: AccessInputs): AccessMoment {
  return {
    nowMs: inputs.nowMs,
    graceMs: inputs.graceMs,
    confirmedAtMs: inputs.confirmedAtMs,
  };
}

export function resolveAccessFacts(inputs: AccessInputs): Facts {
  const subscription = inputs.signedIn ? inputs.subscription : null;
  const member =
    subscription !== null &&
    membershipGrantsAccess(standingOf(subscription), momentOf(inputs));
  const live = subscription !== null && isMembershipLive(subscription.status);
  return {
    auth: inputs.signedIn ? 'verified' : 'anonymous',
    ...(inputs.accountId === undefined
      ? {}
      : { accountId: inputs.signedIn ? inputs.accountId : null }),
    membership: member ? 'active' : 'none',
    subscription: live ? 'live' : 'none',
    billing: inputs.billingEnabled ? 'on' : 'off',
  };
}

export function accessFactsChangeAtMs(inputs: AccessInputs): number | null {
  const subscription = inputs.subscription;
  if (!inputs.signedIn || subscription === null) return null;
  return membershipAccessLapsesAtMs(standingOf(subscription), momentOf(inputs));
}
