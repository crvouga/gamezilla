import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { queryRequires } from '@libs/permissions-shared-ts/query-permission';
import { profilesByIds } from '@libs/profile-shared-ts/profiles-by-ids-query';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';

export const multiplayerSessionQuery = defineQuery({
  name: 'chessMultiplayerSession',
  authorize: queryRequires(PERMISSION.matchmakingView),
  async run(ctx) {
    const [players, games, searches, ratings, setups, hands] =
      await Promise.all([
        ctx.db.query(
          sql`SELECT * FROM chess_multiplayer_players WHERE owner_id = ${ctx.env.actorId}`
        ),
        ctx.db.query(sql`
      WITH user_games AS (
        SELECT * FROM chess_multiplayer_games WHERE white_id = ${ctx.env.actorId}
        UNION
        SELECT * FROM chess_multiplayer_games WHERE black_id = ${ctx.env.actorId}
        UNION
        SELECT * FROM chess_multiplayer_games WHERE red_id = ${ctx.env.actorId}
        UNION
        SELECT * FROM chess_multiplayer_games WHERE blue_id = ${ctx.env.actorId}
      )
      SELECT * FROM user_games
      ORDER BY created_at DESC`),
        ctx.db.query(
          sql`SELECT * FROM chess_opponent_searches WHERE owner_id = ${ctx.env.actorId}`
        ),
        ctx.db.query(
          sql`SELECT * FROM chess_multiplayer_ratings WHERE owner_id = ${ctx.env.actorId}`
        ),
        ctx.db.query(
          sql`SELECT * FROM chess_multiplayer_setups WHERE owner_id = ${ctx.env.actorId}`
        ),
        ctx.db.query(
          sql`SELECT * FROM chess_multiplayer_hands WHERE owner_id = ${ctx.env.actorId}`
        ),
      ]);
    const ids = [
      ...new Set(
        games.flatMap((game) => [
          game['white_id'],
          game['black_id'],
          game['red_id'],
          game['blue_id'],
        ])
      ),
    ].filter((id): id is string => typeof id === 'string' && id.length > 0);
    const profiles = await profilesByIds.run(ctx, {
      ids: ids.length > 0 ? ids : ['__no_multiplayer_profile__'],
    });
    return {
      ...profiles,
      chess_multiplayer_ratings: ratings,
      chess_multiplayer_setups: setups,
      chess_multiplayer_hands: hands,
      chess_multiplayer_players: players,
      chess_multiplayer_games: games,
      chess_opponent_searches: searches,
    };
  },
});
