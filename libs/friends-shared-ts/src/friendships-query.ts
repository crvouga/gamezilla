import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { z } from 'zod';

const friendshipEndpointsSchema = z.object({
  user_low: z.string(),
  user_high: z.string(),
});

type FriendshipEndpoints = z.infer<typeof friendshipEndpointsSchema>;

function peerId(actor: string, row: FriendshipEndpoints): string {
  return row.user_low === actor ? row.user_high : row.user_low;
}

const PROFILE_IN_SENTINEL = '__workload_sentinel__';

export const friendships = defineQuery({
  name: 'friendships',
  async run(ctx) {
    const actor = ctx.env.actorId;
    const rows = await ctx.db.query(sql`
      SELECT id, user_low, user_high, created_at, source_request_id, deleted_at
      FROM friends_friendships
      WHERE user_low = ${actor}
      UNION
      SELECT id, user_low, user_high, created_at, source_request_id, deleted_at
      FROM friends_friendships
      WHERE user_high = ${actor}
`);
    const endpoints = z.array(friendshipEndpointsSchema).parse(rows);
    const peerIds = [
      ...new Set(
        endpoints
          .map((row) => peerId(actor, row))
          .filter((id) => id.length > 0 && id !== actor)
      ),
    ];
    const idsForIn = peerIds.length > 0 ? peerIds : [PROFILE_IN_SENTINEL];
    const profiles = await ctx.db.query(sql`
      SELECT id, created_at, username, username_norm, avatar_config, username_changed_at, account_kind, deleted_at
      FROM profile
      WHERE id IN (${join(idsForIn)})
`);
    return {
      friends_friendships: rows,
      profile: peerIds.length > 0 ? profiles : [],
    };
  },
});
