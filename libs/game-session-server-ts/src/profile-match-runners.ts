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

async function isFriendPair(
  db: QueryCtx['db'],
  userA: string,
  userB: string
): Promise<boolean> {
  const [low, high] = userA < userB ? [userA, userB] : [userB, userA];
  const rows = await db.query(sql<{ readonly id: string }>`
    SELECT id FROM friends_friendships
    WHERE user_low = ${low} AND user_high = ${high} AND deleted_at IS NULL LIMIT 1
  `);
  return rows.length > 0;
}

async function targetAllowsMatchView(
  db: QueryCtx['db'],
  viewerId: string,
  targetId: string,
  column: 'matches_visibility' | 'stats_visibility'
): Promise<boolean> {
  const blocked = await db.query(sql<{ readonly id: string }>`
    SELECT id FROM friends_blocks
    WHERE deleted_at IS NULL AND blocker_id = ${viewerId} AND blocked_id = ${targetId}
    UNION ALL
    SELECT id FROM friends_blocks
    WHERE deleted_at IS NULL AND blocker_id = ${targetId} AND blocked_id = ${viewerId}
    LIMIT 1
  `);
  if (blocked.length > 0) return false;
  const rows = await db.query(sql`
    SELECT account_private, matches_visibility, stats_visibility
    FROM profile_privacy_settings
    WHERE owner_id = ${targetId} AND deleted_at IS NULL LIMIT 1
  `);
  const row = rows[0];
  const rawLevel = row?.[column];
  const level = typeof rawLevel === 'string' ? rawLevel : 'everyone';
  if (level === 'nobody') return false;
  const isPrivate =
    row?.['account_private'] === true || row?.['account_private'] === 1;
  if (level === 'friends' || isPrivate) {
    return isFriendPair(db, viewerId, targetId);
  }
  return true;
}

async function canViewUserMatchData(
  ctx: QueryCtx,
  params: OwnParams,
  column: 'matches_visibility' | 'stats_visibility'
): Promise<boolean> {
  const viewerId = ctx.env.actorId;
  if (viewerId.length === 0) return false;
  if (params.userId === viewerId) {
    return (await decideInQuery(ctx, PERMISSION.matchmakingView)).allowed;
  }
  try {
    const allowed = await targetAllowsMatchView(
      ctx.db,
      viewerId,
      params.userId,
      column
    );
    if (!allowed) return false;
    return (await decideInQuery(ctx, PERMISSION.matchmakingView)).allowed;
  } catch (err) {
    if (String(err).includes('no such table')) return false;
    throw err;
  }
}

const authorizeMatches = (ctx: QueryCtx, params: OwnParams) =>
  canViewUserMatchData(ctx, params, 'matches_visibility');

const authorizeStats = (ctx: QueryCtx, params: OwnParams) =>
  canViewUserMatchData(ctx, params, 'stats_visibility');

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
