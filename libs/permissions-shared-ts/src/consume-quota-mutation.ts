import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';
import { evaluateQuota } from './evaluate-quota';
import { LEDGER_QUOTA_ACTIONS } from './permission-catalog';
import type { AccessIdentity } from './read-access';

const MAX_KEY_LENGTH = 200;

export const consumeQuotaArgs = z.object({
  id: z.string().min(1).max(MAX_KEY_LENGTH),
  quota: z.enum(LEDGER_QUOTA_ACTIONS),
  idempotencyKey: z.string().min(1).max(MAX_KEY_LENGTH),
  amount: z.number().int().min(1).max(100).default(1),
});

export type ConsumeQuotaArgs = z.output<typeof consumeQuotaArgs>;

type KeyRow = { readonly id: string };

export type QuotaDenialMeta = { readonly decision: Decision };

async function keyAlreadyConsumed(
  tx: MutationDb,
  ownerId: string,
  key: string
): Promise<boolean> {
  const rows = await tx.query<KeyRow>(sql<KeyRow>`
    SELECT id FROM permissions_quota_ledger
    WHERE owner_id = ${ownerId} AND idempotency_key = ${key}
  `);
  return rows.length > 0;
}

export type ConsumeClock = {
  readonly nowMs: number;
  readonly clientAtMs: number;
};

export async function applyConsume(
  tx: MutationDb,
  identity: AccessIdentity,
  args: ConsumeQuotaArgs,
  clock: ConsumeClock
): Promise<void> {
  const ownerId = identity.actorId;
  if (await keyAlreadyConsumed(tx, ownerId, args.idempotencyKey)) return;
  const decision = await evaluateQuota(tx, {
    identity,
    quota: args.quota,
    nowMs: clock.nowMs,
    clientAtMs: clock.clientAtMs,
    amount: args.amount,
  });
  if (!decision.allowed) {
    const meta: QuotaDenialMeta = { decision };
    throw new MutationError(
      decision.reason ?? 'not_granted',
      `Quota ${args.quota} denied.`,
      meta
    );
  }
  await tx.run(sql`
    INSERT INTO permissions_quota_ledger (
      id, owner_id, quota, idempotency_key, amount, consumed_at,
      policy_version
    )
    VALUES (
      ${args.id}, ${ownerId}, ${args.quota}, ${args.idempotencyKey},
      ${args.amount}, ${new Date(clock.nowMs).toISOString()},
      ${decision.policyVersion}
    )
  `);
}

export const consumeQuotaMutation = defineMutation({
  name: 'consumeQuota',
  args: consumeQuotaArgs,
  async run({ tx, env }, args) {
    const nowMs = (env.serverNow ?? env.now)().getTime();
    await applyConsume(tx, env, args, {
      nowMs,
      clientAtMs: Math.min(env.now().getTime(), nowMs),
    });
  },
});
