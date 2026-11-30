import {
  eraseAccount,
  expireExport,
  prepareExport,
  withdrawAccount,
} from '@libs/account-privacy-shared-ts/messages';
import { accountMutationEnv } from '@libs/auth-shared-ts/account-mutation-env';
import type { AccountPrivacyContribution } from '@libs/sub-shared-ts/account-privacy';
import { accountWithdrawalChanged } from '@libs/sub-shared-ts/account-privacy';
import type { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import type { OutboxConsumerCtx } from '@pkgs/outbox-shared-ts/types';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MutationCtx } from '@pkgs/sync-engine-shared-ts/mutations-types';
import {
  exportDeadlineOf,
  type PrivacyRequestJudged,
  privacyRequestDueConsumer,
  privacyRequestOf,
  recordPrivacyRequest,
} from './privacy-request-outcomes';

function accountContext(
  ctx: OutboxConsumerCtx,
  accountId: string
): MutationCtx {
  return {
    tx: ctx.tx,
    env: accountMutationEnv(accountId, ctx),
  };
}

async function updateWithdrawalStatus(
  ctx: OutboxConsumerCtx,
  accountId: string,
  contributions: readonly AccountPrivacyContribution[]
) {
  const context = accountContext(ctx, accountId);
  const states = await Promise.all(
    contributions.map(
      (contribution) => contribution.withdrawalStatus?.(context) ?? 'complete'
    )
  );
  const status = states.includes('pending') ? 'pending' : 'complete';
  await ctx.tx.run(
    sql`UPDATE profile_account_privacy SET cancellation_status = ${status} WHERE owner_id = ${accountId}`
  );
  await ctx.tx.run(
    sql`UPDATE profile_deletion_receipts SET cancellation_status = ${status} WHERE owner_id = ${accountId}`
  );
  return { notifyUserIds: [accountId] };
}

async function generateExport(
  ctx: OutboxConsumerCtx,
  accountId: string,
  ports: ExportPorts
): Promise<void> {
  const { contributions, rooms } = ports;
  const state = await ctx.tx.query(
    sql<{
      deletion_at: string | null;
      export_status: string;
    }>`SELECT deletion_at, export_status FROM profile_account_privacy WHERE owner_id = ${accountId}`
  );
  if (state[0]?.deletion_at != null || state[0]?.export_status !== 'Preparing')
    return;
  const deadline = exportDeadlineOf(await privacyRequestOf(ctx, accountId));
  try {
    const categories: Record<string, unknown> = {};
    for (const contribution of contributions)
      categories[contribution.name] = await contribution.snapshot(
        accountContext(ctx, accountId),
        rooms
      );
    const detail = JSON.stringify({ accountId, categories }, null, 2);
    if (ctx.objectStore === undefined)
      throw new Error('Export storage port missing');
    await ctx.objectStore.put(
      `privacy/exports/${accountId}.json`,
      new TextEncoder().encode(detail),
      'application/json'
    );
    const summary = `Personal data for your account\nPrepared ${new Date(ctx.clock.now()).toISOString()}\n\n${Object.entries(
      categories
    )
      .map(([name, value]) => `${name}\n${JSON.stringify(value, null, 2)}`)
      .join('\n\n')}`;
    await ctx.tx.run(
      sql`UPDATE profile_account_privacy SET export_status = ${'Ready'}, ready_at = ${new Date(ctx.clock.now()).toISOString()}, export_detail = ${detail}, export_summary = ${summary} WHERE owner_id = ${accountId} AND deletion_at IS NULL`
    );
    await new Outbox(accountContext(ctx, accountId)).send({
      id: ctx.createId(),
      message: expireExport({ accountId }),
      availableAt: new Date(ctx.clock.now() + 7 * 86_400_000),
    });
    // Ready late, its due check counts it.
    if (deadline !== null && ctx.clock.now() <= deadline) ports.judged(true);
  } catch {
    await ctx.tx.run(
      sql`UPDATE profile_account_privacy SET export_status = ${'ExportFailed'}, export_detail = ${null}, export_summary = ${null} WHERE owner_id = ${accountId} AND deletion_at IS NULL`
    );
    // A failed copy is never ready: counted now, since asking again replaces it.
    ports.judged(false);
  }
}

type ExportPorts = {
  readonly contributions: readonly AccountPrivacyContribution[];
  readonly rooms: RoomServicePort;
  readonly judged: PrivacyRequestJudged;
};

/** Erases an account; an erasure that completes by its deadline counts as kept. */
async function eraseAccountData(
  ctx: OutboxConsumerCtx,
  accountId: string,
  ports: ExportPorts
): Promise<void> {
  const before = await privacyRequestOf(ctx, accountId);
  for (const contribution of ports.contributions)
    await contribution.erase(accountContext(ctx, accountId), ports.rooms);
  const nowMs = ctx.clock.now();
  await ctx.tx.run(
    sql`UPDATE profile_account_privacy SET erased_at = ${new Date(nowMs).toISOString()}, export_detail = ${null}, export_summary = ${null} WHERE owner_id = ${accountId}`
  );
  if (
    before !== null &&
    before.erased_at === null &&
    before.erase_by !== null &&
    nowMs <= new Date(before.erase_by).getTime()
  )
    ports.judged(true);
}

export function registerPrivacyConsumers(
  registry: OutboxConsumerRegistry,
  contributions: readonly AccountPrivacyContribution[],
  rooms: RoomServicePort,
  options: {
    readonly exportPreparation?: 'automatic' | 'on-demand';
    readonly judged?: PrivacyRequestJudged;
  } = {}
): void {
  const judged = options.judged ?? recordPrivacyRequest;
  const exportPreparation = options.exportPreparation ?? 'automatic';
  registry.register({
    id: 'profile-withdrawal-status',
    on: accountWithdrawalChanged,
    handler: (ctx, payload) =>
      updateWithdrawalStatus(ctx, payload.accountId, contributions),
  });
  registry.register({
    id: 'profile-expire-export',
    on: expireExport,
    handler: async (ctx, payload) => {
      const cutoff = new Date(ctx.clock.now() - 7 * 86_400_000).toISOString();
      const rows = await ctx.tx.query(
        sql<{
          ready_at: string | null;
        }>`SELECT ready_at FROM profile_account_privacy WHERE owner_id = ${payload.accountId}`
      );
      if (
        rows[0]?.ready_at == null ||
        Date.parse(String(rows[0].ready_at)) > Date.parse(cutoff)
      )
        return;
      if (ctx.objectStore === undefined)
        throw new Error('Privacy storage port missing');
      await ctx.objectStore.delete(`privacy/exports/${payload.accountId}.json`);
      await ctx.tx.run(
        sql`UPDATE profile_account_privacy SET export_status = ${'Expired'}, export_detail = ${null}, export_summary = ${null} WHERE owner_id = ${payload.accountId}`
      );
      return { notifyUserIds: [payload.accountId] };
    },
  });
  if (exportPreparation === 'automatic')
    registry.register(exportPreparationConsumer(contributions, rooms, judged));
  registry.register({
    id: 'profile-erase-account',
    on: eraseAccount,
    handler: (ctx, payload) =>
      eraseAccountData(ctx, payload.accountId, {
        contributions,
        rooms,
        judged,
      }),
  });
  registry.register(privacyRequestDueConsumer(judged));
  registry.register({
    id: 'profile-withdraw-account',
    on: withdrawAccount,
    handler: async (ctx, payload) => {
      if (ctx.objectStore === undefined)
        throw new Error('Privacy storage port missing');
      await ctx.objectStore.delete(`privacy/exports/${payload.accountId}.json`);
      return updateWithdrawalStatus(ctx, payload.accountId, contributions);
    },
  });
}

export function exportPreparationConsumer(
  contributions: readonly AccountPrivacyContribution[],
  rooms: RoomServicePort,
  judged: PrivacyRequestJudged = recordPrivacyRequest
) {
  return {
    id: 'profile-prepare-export',
    on: prepareExport,
    handler: async (
      ctx: OutboxConsumerCtx,
      payload: { readonly accountId: string }
    ) => {
      await generateExport(ctx, payload.accountId, {
        contributions,
        rooms,
        judged,
      });
      return { notifyUserIds: [payload.accountId] };
    },
  };
}
