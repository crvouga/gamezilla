import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type {
  MutationDb,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';

import type { AccessScope } from './access-scope';
import { decideForActor } from './decide-for-actor';
import { evaluateQuota } from './evaluate-quota';
import type { AppGrantKey, AppQuota } from './permission-catalog';

type MutationCtx = { readonly tx: MutationDb; readonly env: MutationEnv };

export async function decideInMutation(
  ctx: MutationCtx,
  key: AppGrantKey,
  scope?: AccessScope
): Promise<Decision> {
  const nowMs = (ctx.env.serverNow ?? ctx.env.now)().getTime();
  return decideForActor(ctx.tx, {
    identity: ctx.env,
    key,
    nowMs,
    clientAtMs: Math.min(ctx.env.now().getTime(), nowMs),
    scope,
  });
}

export async function requireInMutation(
  ctx: MutationCtx,
  key: AppGrantKey,
  scope?: AccessScope
): Promise<void> {
  const decision = await decideInMutation(ctx, key, scope);
  requireGrantDecision(key, decision);
}

export function requireGrantDecision(
  key: AppGrantKey,
  decision: Decision
): void {
  if (decision.allowed) return;
  throw new MutationError(
    decision.reason ?? 'not_granted',
    `Permission denied: ${key}`,
    { decision }
  );
}

export const QUOTA_NOT_CHARGED = 'quota_not_charged';

type KeyRow = { readonly idempotency_key: unknown };

async function hasCharge(
  ctx: MutationCtx,
  args: { readonly quota: AppQuota; readonly keyPrefix: string }
): Promise<boolean> {
  const rows = await ctx.tx.query<KeyRow>(sql<KeyRow>`
    SELECT idempotency_key FROM permissions_quota_ledger
    WHERE owner_id = ${ctx.env.actorId}
      AND quota = ${args.quota}
      AND deleted_at IS NULL
  `);
  return rows.some(
    (row) =>
      typeof row.idempotency_key === 'string' &&
      row.idempotency_key.startsWith(args.keyPrefix)
  );
}

export async function requireChargedInMutation(
  ctx: MutationCtx,
  args: { readonly quota: AppQuota; readonly keyPrefix: string }
): Promise<void> {
  const nowMs = (ctx.env.serverNow ?? ctx.env.now)().getTime();
  const decision = await evaluateQuota(ctx.tx, {
    identity: ctx.env,
    quota: args.quota,
    nowMs,
    clientAtMs: Math.min(ctx.env.now().getTime(), nowMs),
    amount: 1,
  });
  if (decision.allowed && decision.limit === undefined) return;
  if (await hasCharge(ctx, args)) return;
  if (!decision.allowed) {
    throw new MutationError(
      decision.reason ?? 'not_granted',
      `Quota ${args.quota} denied.`,
      { decision }
    );
  }
  throw new MutationError(
    QUOTA_NOT_CHARGED,
    `Quota ${args.quota} was not charged for this result.`
  );
}
