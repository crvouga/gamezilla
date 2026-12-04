import { ClientConfigKey } from '@libs/app-config-shared-ts/client-config-keys';
import { parseClientConfigRows } from '@libs/app-config-shared-ts/parse-client-config';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import {
  type MutationDb,
  MutationError,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';
import { AD_REWARDS_PER_DAY, adRewardQuota, utcDayStartMs } from './ad-reward';
import { evaluateQuota, usedSince } from './evaluate-quota';
import { QUOTA_ACTIONS } from './permission-catalog';
import type { AccessIdentity } from './read-access';

export const claimAdRewardArgs = z.object({
  id: z.string().min(1).max(200),
  quota: z.enum(QUOTA_ACTIONS),
});

type ClaimArgs = z.output<typeof claimAdRewardArgs>;

export async function applyClaimAdReward(
  tx: MutationDb,
  identity: AccessIdentity,
  args: ClaimArgs,
  nowMs: number
): Promise<void> {
  const owner = identity.actorId;
  const key = `ad.reward:${args.id}`;
  const existing = await tx.query(sql<{ id: string }>`
    SELECT id FROM permissions_quota_ledger
    WHERE owner_id = ${owner} AND idempotency_key = ${key}
  `);
  if (existing.length > 0) return;
  const config = await tx.query(sql<{ id: string; value: unknown }>`
    SELECT id, value FROM client_config
    WHERE id = ${ClientConfigKey.rewardedAdsPublisher} AND deleted_at IS NULL
  `);
  const publisher = parseClientConfigRows(config).rewarded_ads_publisher;
  if (publisher === null || !/^ca-pub-\d{16}$/.test(publisher)) {
    throw new MutationError('not_granted', 'Rewarded ads are disabled.');
  }
  const decision = await evaluateQuota(tx, {
    identity,
    quota: args.quota,
    nowMs,
    clientAtMs: nowMs,
    amount: 0,
  });
  if (decision.limit === undefined) {
    throw new MutationError(
      'not_granted',
      'This feature does not have a daily limit.'
    );
  }
  const quota = adRewardQuota(args.quota);
  const claimed = await usedSince(tx, {
    ownerId: owner,
    quota,
    startMs: utcDayStartMs(nowMs),
  });
  if (claimed >= AD_REWARDS_PER_DAY) {
    throw new MutationError('quota_exhausted', 'Daily ad rewards are used up.');
  }
  await tx.run(sql`
    INSERT INTO permissions_quota_ledger
      (id, owner_id, quota, idempotency_key, amount, consumed_at, policy_version)
    VALUES
      (${args.id}, ${owner}, ${quota}, ${key}, 1, ${new Date(nowMs).toISOString()}, ${decision.policyVersion})
  `);
}

export const claimAdRewardMutation = defineMutation({
  name: 'claimAdReward',
  args: claimAdRewardArgs,
  async run({ tx, env }, args) {
    await applyClaimAdReward(
      tx,
      env,
      args,
      (env.serverNow ?? env.now)().getTime()
    );
  },
});
