import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import {
  decideQuota,
  quotaWindowOf,
} from '@pkgs/permissions-shared-ts/decision';
import { policyAt } from '@pkgs/permissions-shared-ts/policy';
import { resolveSubject } from '@pkgs/permissions-shared-ts/resolve';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { AD_REWARD_UNITS, adRewardQuota, utcDayStartMs } from './ad-reward';
import { unitsSince } from './ledger-time';
import { isQuotaAction } from './permission-catalog';
import type { AccessIdentity, AccessReader } from './read-access';
import { readAccess } from './read-access';

export async function usedSince(
  db: AccessReader,
  args: {
    readonly ownerId: string;
    readonly quota: string;
    readonly startMs: number;
  }
): Promise<number> {
  const rows = await db.query(sql<Record<string, unknown>>`
    SELECT amount, consumed_at
    FROM permissions_quota_ledger
    WHERE owner_id = ${args.ownerId}
      AND quota = ${args.quota}
      AND deleted_at IS NULL
  `);
  return unitsSince(
    rows.map((row) => ({
      amount: row['amount'],
      consumed_at: row['consumed_at'],
    })),
    args.startMs
  );
}

export async function evaluateQuota(
  db: AccessReader,
  args: {
    readonly identity: AccessIdentity;
    readonly quota: string;
    readonly nowMs: number;
    readonly clientAtMs: number;
    readonly amount: number;
  }
): Promise<Decision> {
  const access = await readAccess(db, args.identity, args.nowMs);
  const policy = policyAt(access.policy, args.clientAtMs);
  const subject = resolveSubject(policy, access.facts);
  const window = quotaWindowOf(policy, subject, args.quota, {
    nowMs: args.nowMs,
  });
  const used =
    window === undefined
      ? 0
      : await usedSince(db, {
          ownerId: args.identity.actorId,
          quota: args.quota,
          startMs: window.startMs,
        });
  const bonus =
    window !== undefined && isQuotaAction(args.quota)
      ? AD_REWARD_UNITS[args.quota] *
        (await usedSince(db, {
          ownerId: args.identity.actorId,
          quota: adRewardQuota(args.quota),
          startMs: utcDayStartMs(args.nowMs),
        }))
      : 0;
  return decideQuota(policy, subject, args.quota, {
    used: used - bonus,
    nowMs: args.nowMs,
    amount: args.amount,
  });
}
