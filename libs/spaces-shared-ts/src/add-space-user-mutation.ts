import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';
import { spaceUserEntityId } from './participation-ids';
import { spaceIdArgs } from './space-mutation-helpers';
import { requireSpacePermission } from './space-permission';
export const addSpaceUserMutation = defineMutation({
  name: 'addSpaceUser',
  args: spaceIdArgs.extend({ userId: z.string().min(1) }),
  async run({ tx, env }, { spaceId, userId }) {
    await requireSpacePermission(tx, env, {
      spaceId,
      permission: PERMISSION.spacesManageMembers,
      message: 'Only the host can manage space users.',
    });
    if (userId === env.accountId) {
      throw new MutationError(
        'SPACE_INVALID_INPUT',
        'Host is already a space user.'
      );
    }
    let invitePolicy = 'everyone';
    try {
      const privacyRows = await tx.query(sql<{
        readonly space_invites_policy: string | null;
      }>`
        SELECT space_invites_policy FROM profile_privacy_settings
        WHERE owner_id = ${userId} AND deleted_at IS NULL LIMIT 1
      `);
      invitePolicy = privacyRows[0]?.space_invites_policy ?? 'everyone';
    } catch (err) {
      if (!String(err).includes('no such table')) throw err;
    }
    if (invitePolicy === 'nobody') {
      throw new MutationError(
        'SPACE_INVITES_DISABLED',
        'This person is not accepting space invites.'
      );
    }
    if (invitePolicy === 'friends') {
      const [low, high] =
        env.actorId < userId ? [env.actorId, userId] : [userId, env.actorId];
      const friendRows = await tx.query(sql<{ readonly id: string }>`
        SELECT id FROM friends_friendships
        WHERE user_low = ${low} AND user_high = ${high} AND deleted_at IS NULL LIMIT 1
      `);
      if (friendRows.length === 0) {
        throw new MutationError(
          'SPACE_INVITES_FRIENDS_ONLY',
          'Only friends can invite this person to a space.'
        );
      }
    }
    const id = spaceUserEntityId(spaceId, userId);
    const now = env.now().toISOString();
    await tx.run(sql`
      INSERT INTO spaces_users (
        id, space_id, user_id, created_at, created_by_account_id, joined, participation_revision, deleted_at
      )
      VALUES (${id}, ${spaceId}, ${userId}, ${now}, ${env.accountId}, ${false}, ${0}, ${null})
      ON CONFLICT (id) DO UPDATE SET
        joined = CASE WHEN spaces_users.deleted_at IS NULL THEN spaces_users.joined ELSE ${false} END,
        deleted_at = NULL,
        created_at = excluded.created_at,
        created_by_account_id = excluded.created_by_account_id
    `);
  },
});
