import { userTextArg } from '@libs/moderation-shared-ts/moderated-args';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';

import { memberId, spaceIdArgs } from './space-mutation-helpers';
import { requireSpacePermission } from './space-permission';
export const renameSpaceMutation = defineMutation({
  name: 'renameSpace',
  args: spaceIdArgs.extend({ title: userTextArg('spaceTitle') }),
  async run({ tx, env }, { spaceId, title }) {
    await requireSpacePermission(tx, env, {
      spaceId,
      permission: PERMISSION.spacesRename,
      message: 'Only the host can rename this space.',
    });
    const nextTitle = title.trim();
    await tx.run(sql`
      UPDATE spaces
      SET title = ${nextTitle || null},
          host_id = ${env.deviceId},
          host_member_id = ${memberId(env)}
      WHERE id = ${spaceId}
    `);
  },
});
