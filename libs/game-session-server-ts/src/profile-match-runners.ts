import {
  matchActivity,
  matchLeaderboard,
  matchRecord,
  PROFILE_ACTIVITY_LIMIT,
} from '@libs/game-matchmaking-shared-ts/profile-match-queries';
import {
  boardOf,
  finishedMatchOf,
  gameBoardsOf,
  matchGameIdOf,
  matchResultFor,
} from '@libs/game-matchmaking-shared-ts/profile-match-standings';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { readPersonScope } from '@libs/permissions-shared-ts/person-scope';
import { decideInQuery } from '@libs/permissions-shared-ts/query-permission';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  wireCount,
  wireInstant,
} from '@pkgs/sync-engine-results-shared-ts/result-values';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';

type OwnParams = { readonly userId: string };

async function canViewUserMatchData(
  ctx: QueryCtx,
  params: OwnParams,
  key:
    | typeof PERMISSION.profileViewMatches
    | typeof PERMISSION.profileViewStats
): Promise<boolean> {
  const person = await readPersonScope(ctx.db, {
    viewerId: ctx.env.actorId,
    targetId: params.userId,
  });
  const [view, matchmaking] = await Promise.all([
    decideInQuery(ctx, key, { person }),
    decideInQuery(ctx, PERMISSION.matchmakingView),
  ]);
  return view.allowed && matchmaking.allowed;
}

const authorizeMatches = (ctx: QueryCtx, params: OwnParams) =>
  canViewUserMatchData(ctx, params, PERMISSION.profileViewMatches);

const authorizeStats = (ctx: QueryCtx, params: OwnParams) =>
  canViewUserMatchData(ctx, params, PERMISSION.profileViewStats);

const FINISHED = sql`outcome IN ('white', 'black', 'red', 'blue', 'draw') AND deleted_at IS NULL`;

function userFinishedGamesCte(viewer: string) {
  return sql`
    WITH user_games AS (
      SELECT id, fen, time_control, outcome, created_at, white_id, black_id, red_id, blue_id
      FROM chess_multiplayer_games
      WHERE white_id = ${viewer} AND ${FINISHED}
      UNION
      SELECT id, fen, time_control, outcome, created_at, white_id, black_id, red_id, blue_id
      FROM chess_multiplayer_games
      WHERE black_id = ${viewer} AND ${FINISHED}
      UNION
      SELECT id, fen, time_control, outcome, created_at, white_id, black_id, red_id, blue_id
      FROM chess_multiplayer_games
      WHERE red_id = ${viewer} AND ${FINISHED}
      UNION
      SELECT id, fen, time_control, outcome, created_at, white_id, black_id, red_id, blue_id
      FROM chess_multiplayer_games
      WHERE blue_id = ${viewer} AND ${FINISHED}
    )
  `;
}

const matchRecordRunner = implementQuery(matchRecord, {
  singleStatement: true,
  authorize: authorizeStats,
  async run({ db }, { userId }) {
    const [row] = await db.query(sql<{
      finished: number | string;
      drawn: number | string | null;
      won: number | string | null;
    }>`
      ${userFinishedGamesCte(userId)}
      SELECT
        COUNT(*) AS finished,
        SUM(CASE WHEN outcome = 'draw' THEN 1 ELSE 0 END) AS drawn,
        SUM(CASE WHEN (outcome = 'white' AND white_id = ${userId})
          OR (outcome = 'black' AND black_id = ${userId})
          OR (outcome = 'red' AND red_id = ${userId})
          OR (outcome = 'blue' AND blue_id = ${userId}) THEN 1 ELSE 0 END) AS won
      FROM user_games
    `);
    return {
      finished: wireCount(row?.['finished'] ?? 0),
      won: wireCount(row?.['won'] ?? 0),
      drawn: wireCount(row?.['drawn'] ?? 0),
    };
  },
});

function activityRunner(rules: TurnGames) {
  const gameOf = matchGameIdOf(rules);
  return implementQuery(matchActivity, {
    singleStatement: true,
    authorize: authorizeMatches,
    async run({ db }, { userId }) {
      const rows = await db.query(sql`
        ${userFinishedGamesCte(userId)}
        SELECT id, fen, time_control, outcome, created_at,
          white_id, black_id, red_id, blue_id
        FROM user_games
        ORDER BY created_at DESC, id ASC
        LIMIT ${PROFILE_ACTIVITY_LIMIT}
      `);
      return {
        recent: rows.map((row) => {
          const match = finishedMatchOf(row);
          return {
            id: String(row['id']),
            gameId: gameOf(match),
            result: matchResultFor(match, userId),
            startedAt: wireInstant(row['created_at']),
          };
        }),
      };
    },
  });
}

function leaderboardRunner(rules: TurnGames) {
  const gameOf = matchGameIdOf(rules);
  return implementQuery(matchLeaderboard, {
    singleStatement: true,
    authorize: authorizeStats,
    async run({ db }, { userId }) {
      const rows = await db.query(sql`
        ${userFinishedGamesCte(userId)}
        SELECT fen, time_control, outcome, white_id, black_id, red_id, blue_id
        FROM user_games
      `);
      const matches = rows.map(finishedMatchOf);
      return {
        overall: boardOf(matches),
        games: gameBoardsOf(matches, gameOf),
      };
    },
  });
}

export function profileMatchRunners(rules: TurnGames) {
  return [
    matchRecordRunner,
    activityRunner(rules),
    leaderboardRunner(rules),
  ] as const;
}
