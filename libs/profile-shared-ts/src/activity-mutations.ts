import { requireInMutation } from '@libs/permissions-shared-ts/mutation-permission';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { z } from 'zod';
import {
  activityPostKindSchema,
  PROFILE_POST_MAX_LENGTH,
  reactionEmojiSchema,
  visibilityLevelSchema,
} from './social-types';

export const createActivityPostMutation = defineMutation({
  name: 'createActivityPost',
  args: z.object({
    id: z.string().min(1).max(64),
    body: z.string().trim().min(1).max(PROFILE_POST_MAX_LENGTH),
    kind: activityPostKindSchema.default('status'),
    gameId: z.string().trim().max(48).nullable().optional(),
    visibility: visibilityLevelSchema.default('everyone'),
  }),
  async run({ tx, env }, args) {
    const gameId = args.gameId && args.gameId.length > 0 ? args.gameId : null;
    await tx.run(sql`
      INSERT INTO profile_activity_posts (
        id, author_id, body, kind, game_id, visibility, deleted_at
      ) VALUES (
        ${args.id}, ${env.actorId}, ${args.body}, ${args.kind}, ${gameId},
        ${args.visibility}, NULL
      )
      ON CONFLICT (id) DO NOTHING
    `);
  },
});

export const deleteActivityPostMutation = defineMutation({
  name: 'deleteActivityPost',
  args: z.object({
    id: z.string().min(1).max(64),
  }),
  async run({ tx, env }, { id }) {
    const posts = await tx.query(sql<{ readonly author_id: string }>`
      SELECT author_id FROM profile_activity_posts
      WHERE id = ${id} AND deleted_at IS NULL
      LIMIT 1
    `);
    const post = posts[0];
    if (post === undefined) return;
    await requireInMutation({ tx, env }, PERMISSION.profileDeleteActivity, {
      activityAuthorId: post.author_id,
    });
    const now = (env.serverNow ?? env.now)().toISOString();
    await tx.run(sql`
      UPDATE profile_activity_posts
      SET deleted_at = ${now}
      WHERE id = ${id} AND deleted_at IS NULL
    `);
  },
});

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
