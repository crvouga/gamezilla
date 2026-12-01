import type {
  Membership,
  MembershipChange,
} from '@pkgs/billing-root-shared-ts/membership';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';

const HOUR_MS = 60 * 60 * 1000;

export const MEMBERSHIP_RECHECK_AFTER_PERIOD_END_MS = 24 * HOUR_MS;

export const MEMBERSHIP_RECHECK_MIN_INTERVAL_MS = 24 * HOUR_MS;

export const membershipRecheckDue = createMessageNamespace(
  'billing',
  'membership'
)(
  'recheck-due',
  (
    value
  ): value is {
    readonly provider: string;
    readonly subscriptionId: string;
  } =>
    isPlainRecord(value) &&
    typeof value['provider'] === 'string' &&
    typeof value['subscriptionId'] === 'string'
);

export function membershipRecheckAtMs(
  membership: Pick<Membership, 'status' | 'periodEndMs'>,
  nowMs: number
): number | null {
  if (membership.status === 'ended') return null;
  const afterPeriod =
    (membership.periodEndMs ?? nowMs) + MEMBERSHIP_RECHECK_AFTER_PERIOD_END_MS;
  return Math.max(afterPeriod, nowMs + MEMBERSHIP_RECHECK_MIN_INTERVAL_MS);
}

export type MembershipRecheckTarget = {
  readonly provider: string;
  readonly subscriptionId: string;
};

export async function scheduleMembershipRecheck(
  tx: SqlTx,
  change: MembershipChange,
  nowMs: number
): Promise<void> {
  const atMs = membershipRecheckAtMs(change.membership, nowMs);
  if (atMs === null) return;
  await scheduleMembershipRecheckAt(tx, change, { atMs, nowMs });
}

export async function scheduleMembershipRecheckAt(
  tx: SqlTx,
  target: MembershipRecheckTarget,
  at: { readonly atMs: number; readonly nowMs: number }
): Promise<void> {
  const id = `billing-recheck:${target.provider}:${target.subscriptionId}:${String(at.atMs)}`;
  await new Outbox({
    tx,
    env: { now: () => new Date(at.nowMs), createId: () => id },
  }).send({
    id,
    message: membershipRecheckDue({
      provider: target.provider,
      subscriptionId: target.subscriptionId,
    }),
    availableAt: new Date(at.atMs),
  });
}
