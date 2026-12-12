import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';

export const ownAccountDevices = defineQuery({
  name: 'ownAccountDevices',
  limit: 500,
  async run(ctx) {
    const rows = await ctx.db.query(sql`
      SELECT id, user_id, device_id, created_at, updated_at, deleted_at
      FROM auth_account_devices
      WHERE user_id = ${ctx.env.actorId}
      UNION
      SELECT id, user_id, device_id, created_at, updated_at, deleted_at
      FROM auth_account_devices
      WHERE device_id = ${ctx.env.deviceId}
      ORDER BY id
`);
    return { auth_account_devices: rows };
  },
});
