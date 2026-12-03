import { requireInMutation } from '@libs/permissions-shared-ts/mutation-permission';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { z } from 'zod';
import { prepareExport } from './messages';
import {
  EXPORT_READY_WITHIN_MS,
  schedulePrivacyRequestDue,
} from './privacy-deadlines';

export const requestPersonalDataExportMutation = defineMutation({
  name: 'requestPersonalDataExport',
  args: z.object({}),
  requiresOnline: true,
  pendingUx: 'pending',
  async run(ctx) {
    await requireInMutation(ctx, PERMISSION.profileExportData);
    const nowMs = (ctx.env.serverNow ?? ctx.env.now)().getTime();
    const now = new Date(nowMs).toISOString();
    await ctx.tx.run(sql`
      INSERT INTO profile_account_privacy (id, owner_id, export_status, requested_at, export_detail, export_summary)
      VALUES (${ctx.env.actorId}, ${ctx.env.actorId}, ${'Preparing'}, ${now}, ${null}, ${null})
      ON CONFLICT (owner_id) DO UPDATE SET export_status = ${'Preparing'}, requested_at = ${now}, ready_at = ${null}, export_detail = ${null}, export_summary = ${null}
    `);
    await new Outbox(ctx).send({
      id: ctx.env.createId(),
      message: prepareExport({ accountId: ctx.env.actorId }),
      availableAt: new Date(nowMs + 1_000),
    });
    await schedulePrivacyRequestDue(ctx, {
      accountId: ctx.env.actorId,
      request: 'export',
      deadlineAtMs: nowMs + EXPORT_READY_WITHIN_MS,
    });
  },
});
