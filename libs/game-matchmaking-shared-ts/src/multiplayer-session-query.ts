import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { queryRequires } from '@libs/permissions-shared-ts/query-permission';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';

function participantProfilesSql(actor: string) {
  return sql`
    WITH user_games AS (
      SELECT white_id, black_id, red_id, blue_id FROM chess_multiplayer_games WHERE white_id = ${actor}
      UNION ALL
      SELECT white_id, black_id, red_id, blue_id FROM chess_multiplayer_games WHERE black_id = ${actor}
      UNION ALL
      SELECT white_id, black_id, red_id, blue_id FROM chess_multiplayer_games WHERE red_id = ${actor}
      UNION ALL
      SELECT white_id, black_id, red_id, blue_id FROM chess_multiplayer_games WHERE blue_id = ${actor}
    ),
    participant_ids AS (
      SELECT white_id AS id FROM user_games WHERE white_id IS NOT NULL AND white_id <> ''
      UNION
      SELECT black_id AS id FROM user_games WHERE black_id IS NOT NULL AND black_id <> ''
      UNION
      SELECT red_id AS id FROM user_games WHERE red_id IS NOT NULL AND red_id <> ''
      UNION
      SELECT blue_id AS id FROM user_games WHERE blue_id IS NOT NULL AND blue_id <> ''
    )
    SELECT p.id, p.created_at, p.updated_at,
      CASE WHEN p.deleted_at IS NULL THEN p.username ELSE '' END AS username,
      CASE WHEN p.deleted_at IS NULL THEN p.username_norm ELSE NULL END AS username_norm,
      CASE WHEN p.deleted_at IS NULL THEN p.avatar_config ELSE NULL END AS avatar_config,
      CASE WHEN p.deleted_at IS NULL THEN p.account_kind ELSE NULL END AS account_kind,
      p.username_changed_at, p.deleted_at
    FROM profile AS p
    INNER JOIN participant_ids AS pid ON pid.id = p.id
    ORDER BY p.id
  `;
}

export const multiplayerSessionQuery = defineQuery({
  name: 'chessMultiplayerSession',
  authorize: queryRequires(PERMISSION.matchmakingView),
  async run(ctx) {
    const actor = ctx.env.actorId;
    const [players, games, searches, ratings, setups, hands, profiles] =
      await Promise.all([
        ctx.db.query(
          sql`SELECT * FROM chess_multiplayer_players WHERE owner_id = ${actor} ORDER BY id`
        ),
        ctx.db.query(sql`
      WITH user_games AS (
        SELECT * FROM chess_multiplayer_games WHERE white_id = ${actor}
        UNION
        SELECT * FROM chess_multiplayer_games WHERE black_id = ${actor}
        UNION
        SELECT * FROM chess_multiplayer_games WHERE red_id = ${actor}
        UNION
        SELECT * FROM chess_multiplayer_games WHERE blue_id = ${actor}
      )
      SELECT * FROM user_games
      ORDER BY created_at DESC, id ASC`),
        ctx.db.query(
          sql`SELECT * FROM chess_opponent_searches WHERE owner_id = ${actor} ORDER BY id`
        ),
        ctx.db.query(
          sql`SELECT * FROM chess_multiplayer_ratings WHERE owner_id = ${actor} ORDER BY id`
        ),
        ctx.db.query(
          sql`SELECT * FROM chess_multiplayer_setups WHERE owner_id = ${actor} ORDER BY id`
        ),
        ctx.db.query(
          sql`SELECT * FROM chess_multiplayer_hands WHERE owner_id = ${actor} ORDER BY id`
        ),
        ctx.db.query(participantProfilesSql(actor)),
      ]);
    return {
      profile: profiles,
      chess_multiplayer_ratings: ratings,
      chess_multiplayer_setups: setups,
      chess_multiplayer_hands: hands,
      chess_multiplayer_players: players,
      chess_multiplayer_games: games,
      chess_opponent_searches: searches,
    };
  },
});
