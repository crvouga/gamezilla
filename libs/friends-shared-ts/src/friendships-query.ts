import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';

export const friendships = defineQuery({
  name: 'friendships',
  async run(ctx) {
    const actor = ctx.env.actorId;
    const [rows, profiles] = await Promise.all([
      ctx.db.query(sql`
        SELECT id, user_low, user_high, created_at, source_request_id, deleted_at
        FROM friends_friendships
        WHERE user_low = ${actor}
        UNION
        SELECT id, user_low, user_high, created_at, source_request_id, deleted_at
        FROM friends_friendships
        WHERE user_high = ${actor}
        ORDER BY id
      `),
      ctx.db.query(sql`
        WITH peer_ids AS (
          SELECT user_high AS id
          FROM friends_friendships
          WHERE user_low = ${actor} AND user_high <> '' AND user_high <> ${actor}
          UNION
          SELECT user_low AS id
          FROM friends_friendships
          WHERE user_high = ${actor} AND user_low <> '' AND user_low <> ${actor}
        )
        SELECT p.id, p.created_at, p.username, p.username_norm, p.avatar_config, p.username_changed_at, p.account_kind, p.deleted_at
        FROM profile AS p
        INNER JOIN peer_ids AS pid ON pid.id = p.id
        ORDER BY p.id
      `),
    ]);
    return {
      friends_friendships: rows,
      profile: profiles,
    };
  },
});
