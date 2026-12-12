import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { z } from 'zod';
import { reactionEmojiSchema } from './social-types';

export const toggleActivityReactionMutation = defineMutation({
  name: 'toggleActivityReaction',
  args: z.object({
    id: z.string().min(1).max(64),
    targetKey: z.string().min(1).max(128),
    targetOwnerId: z.string().min(1).max(64),
    emoji: reactionEmojiSchema,
  }),
  async run({ tx, env }, args) {
    const existing = await tx.query(sql<{
      id: string;
      emoji: string;
      deleted_at: string | null;
    }>`
      SELECT id, emoji, deleted_at
      FROM profile_activity_reactions
      WHERE target_key = ${args.targetKey} AND user_id = ${env.actorId}
    `);
    const current = existing[0];
    if (
      current !== undefined &&
      current.deleted_at === null &&
      current.emoji === args.emoji
    ) {
      const now = (env.serverNow ?? env.now)().toISOString();
      await tx.run(sql`
        UPDATE profile_activity_reactions
        SET deleted_at = ${now}
        WHERE id = ${current.id}
      `);
      return;
    }
    await tx.run(sql`
      INSERT INTO profile_activity_reactions (
        id, target_key, target_owner_id, user_id, emoji, deleted_at
      ) VALUES (
        ${args.id}, ${args.targetKey}, ${args.targetOwnerId},
        ${env.actorId}, ${args.emoji}, NULL
      )
      ON CONFLICT (target_key, user_id) DO UPDATE SET
        emoji = EXCLUDED.emoji,
        deleted_at = NULL
    `);
  },
});
