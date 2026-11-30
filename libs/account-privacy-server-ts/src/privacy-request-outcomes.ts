import {
  type PrivacyRequestDue,
  privacyRequestDue,
} from '@libs/account-privacy-shared-ts/messages';
import { EXPORT_READY_WITHIN_MS } from '@libs/account-privacy-shared-ts/privacy-deadlines';
import { createServiceRecorder } from '@pkgs/observability-root-shared-ts/experience-metrics';
import type { OutboxConsumerCtx } from '@pkgs/outbox-shared-ts/types';
import sql from '@pkgs/sql-root-shared-ts/sql';

/**
 * Counts one privacy request as kept on time (`true`) or not (`false`).
 * Every deletion and data copy is counted exactly once: on time when it
 * completes by its promised time, otherwise when that time comes (by the
 * request's due check), whether it completes later or never.
 */
export type PrivacyRequestJudged = (onTime: boolean) => void;

export const recordPrivacyRequest: PrivacyRequestJudged = (onTime) =>
  createServiceRecorder().record('privacy-request', onTime);

type PrivacyRow = {
  readonly erase_by: string | null;
  readonly erased_at: string | null;
  readonly export_status: string | null;
  readonly requested_at: string | null;
  readonly ready_at: string | null;
};

const ms = (value: string | null): number | null =>
  value === null ? null : new Date(value).getTime();

export async function privacyRequestOf(
  ctx: Pick<OutboxConsumerCtx, 'tx'>,
  accountId: string
): Promise<PrivacyRow | null> {
  const rows = await ctx.tx.query(sql<PrivacyRow>`
    SELECT erase_by, erased_at, export_status, requested_at, ready_at
      FROM profile_account_privacy WHERE owner_id = ${accountId}
  `);
  return rows[0] ?? null;
}

export function exportDeadlineOf(row: PrivacyRow | null): number | null {
  const requestedAt = ms(row?.requested_at ?? null);
  return requestedAt === null ? null : requestedAt + EXPORT_READY_WITHIN_MS;
}

/**
 * Whether the promise is broken once its time has come: still not done, or
 * done late. A request the person replaced since (asked again, or confirmed
 * deletion again) is no longer the one promised, and a copy that failed was
 * counted when it failed.
 */
export function brokenAtDeadline(
  row: PrivacyRow | null,
  due: PrivacyRequestDue
): boolean {
  if (row === null) return false;
  if (due.request === 'deletion') {
    if (ms(row.erase_by) !== due.deadlineAtMs) return false;
    const erasedAt = ms(row.erased_at);
    return erasedAt === null || erasedAt > due.deadlineAtMs;
  }
  if (exportDeadlineOf(row) !== due.deadlineAtMs) return false;
  if (row.export_status === 'Preparing') return true;
  const readyAt = ms(row.ready_at);
  return (
    row.export_status === 'Ready' &&
    readyAt !== null &&
    readyAt > due.deadlineAtMs
  );
}

export function privacyRequestDueConsumer(judged: PrivacyRequestJudged) {
  return {
    id: 'profile-privacy-request-due',
    on: privacyRequestDue,
    handler: async (ctx: OutboxConsumerCtx, due: PrivacyRequestDue) => {
      if (brokenAtDeadline(await privacyRequestOf(ctx, due.accountId), due))
        judged(false);
    },
  };
}
