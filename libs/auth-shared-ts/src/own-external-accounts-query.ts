import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';

export const ownExternalAccounts = defineQuery({
  name: 'ownExternalAccounts',
  limit: 20,
  async run(ctx) {
    const rows = await ctx.db.query(sql<Record<string, unknown>>`
      SELECT
        a.id,
        a.user_id,
        a.provider,
        a.external_id,
        a.metadata,
        a.created_at,
        a.updated_at,
        a.deleted_at
      FROM (
        SELECT ${ctx.env.actorId} AS user_id
        UNION
        SELECT user_id FROM auth_account_devices WHERE device_id = ${ctx.env.deviceId}
      ) AS targets
      JOIN auth_external_accounts AS a ON a.user_id = targets.user_id
      ORDER BY a.id
`);
    return {
      auth_external_accounts: rows
        .filter(
          (row) =>
            row['user_id'] === ctx.env.actorId || row['deleted_at'] != null
        )
        .map((row) =>
          row['deleted_at'] == null
            ? row
            : { ...row, external_id: null, metadata: null }
        )
        .sort(
          (a, b) =>
            Number(a['deleted_at'] == null) - Number(b['deleted_at'] == null)
        ),
    };
  },
});
