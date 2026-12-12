import { writtenText } from '@libs/moderation-shared-ts/user-written';
import {
  type PersonScope,
  readPersonScope,
} from '@libs/permissions-shared-ts/access-scope';
import { scopedDeciderForActor } from '@libs/permissions-shared-ts/decide-for-actor';
import {
  type AppGrantKey,
  PERMISSION,
} from '@libs/permissions-shared-ts/permission-catalog';
import {
  type ActivityFeedItem,
  USER_ACTIVITY_FEED_LIMIT,
  USER_FRIENDS_LIST_LIMIT,
  type UserFriendEntry,
  userActivityFeed,
  userFriendsList,
} from '@libs/profile-shared-ts/social-result-queries';
import type { ReactionEmoji } from '@libs/profile-shared-ts/social-types';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { wireInstant } from '@pkgs/sync-engine-results-shared-ts/result-values';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import { isMissingRelation, rowsOrEmpty } from './missing-relation';
import {
  coreSocialActivitySql,
  emptyItem,
  mapCoreSocialToFeed,
  mapLessonsToFeed,
  mapPuzzlesToFeed,
  userLessonsSql,
  userMatchesSql,
  userPuzzlesSql,
} from './social-activity-sql';

type QueryDb = QueryCtx['db'];

function asReactionEmoji(raw: unknown): ReactionEmoji | null {
  if (
    raw === 'heart' ||
    raw === 'fire' ||
    raw === 'clap' ||
    raw === 'trophy' ||
    raw === 'gg'
  ) {
    return raw;
  }
  return null;
}

async function attachReactions(
  db: QueryDb,
  viewerId: string,
  items: readonly ActivityFeedItem[]
): Promise<ActivityFeedItem[]> {
  if (items.length === 0) return [];
  const keys = items.map((item) => item.targetKey);
  const rows = await db.query(sql`
    SELECT target_key, user_id, emoji FROM profile_activity_reactions
    WHERE target_key IN (${join(keys)}) AND deleted_at IS NULL
  `);
  const countsByKey = new Map<string, Map<ReactionEmoji, number>>();
  const mineByKey = new Map<string, ReactionEmoji>();
  for (const row of rows) {
    const targetKey = String(row['target_key'] ?? '');
    const emoji = asReactionEmoji(row['emoji']);
    if (emoji === null) continue;
    let map = countsByKey.get(targetKey);
    if (map === undefined) {
      map = new Map();
      countsByKey.set(targetKey, map);
    }
    map.set(emoji, (map.get(emoji) ?? 0) + 1);
    if (String(row['user_id'] ?? '') === viewerId)
      mineByKey.set(targetKey, emoji);
  }
  return items.map((item) => {
    const map = countsByKey.get(item.targetKey);
    const reactions =
      map === undefined
        ? []
        : Array.from(map.entries()).map(([emoji, count]) => ({ emoji, count }));
    return {
      ...item,
      reactions,
      myReaction: mineByKey.get(item.targetKey) ?? null,
    };
  });
}

function matchResultOf(
  row: Record<string, unknown>,
  userId: string
): 'won' | 'lost' | 'draw' {
  const outcome = String(row['outcome'] ?? '');
  if (outcome === 'draw') return 'draw';
  const winnerMap: Record<string, unknown> = {
    white: row['white_id'],
    black: row['black_id'],
    red: row['red_id'],
    blue: row['blue_id'],
  };
  return String(winnerMap[outcome] ?? '') === userId ? 'won' : 'lost';
}

function mapMatchesToFeed(
  userId: string,
  matches: readonly Record<string, unknown>[]
): ActivityFeedItem[] {
  return matches.map((match) => ({
    ...emptyItem(
      `match:${String(match['id'] ?? '')}`,
      'match',
      wireInstant(match['created_at'])
    ),
    matchResult: matchResultOf(match, userId),
  }));
}

async function fetchSoloActivity(db: QueryDb, userId: string) {
  const lessons = userLessonsSql(userId);
  const puzzles = userPuzzlesSql(userId);
  try {
    const rows = await db.query(sql`
      SELECT 'lesson' AS src, id, created_at, game_id, lesson_id, NULL AS title
      FROM (${lessons}) AS lessons
      UNION ALL
      SELECT src, id, created_at, game_id, NULL AS lesson_id, title
      FROM (${puzzles}) AS puzzles
    `);
    return [
      rows.filter((row) => row['src'] === 'lesson'),
      rows.filter((row) => row['src'] !== 'lesson'),
    ] as const;
  } catch (err) {
    if (!isMissingRelation(err)) throw err;
    // Read each source separately so a missing table only hides its own source.
    return Promise.all([rowsOrEmpty(db, lessons), rowsOrEmpty(db, puzzles)]);
  }
}

async function fetchActivitySources(
  db: QueryDb,
  userId: string,
  flags: {
    readonly canMatches: boolean;
    readonly canFriends: boolean;
    readonly canPresence: boolean;
  }
) {
  return Promise.all([
    db.query(coreSocialActivitySql(userId, flags)),
    flags.canMatches
      ? rowsOrEmpty(db, userMatchesSql(userId))
      : Promise.resolve([]),
    fetchSoloActivity(db, userId),
  ]);
}

function compareDescIso(a: ActivityFeedItem, b: ActivityFeedItem): number {
  if (b.createdAt < a.createdAt) return -1;
  if (b.createdAt > a.createdAt) return 1;
  return 0;
}

async function activityAccess(
  ctx: Pick<QueryCtx, 'db' | 'env'>,
  userId: string
) {
  const nowMs = ctx.env.now().getTime();
  const [person, decide] = await Promise.all([
    readPersonScope(ctx.db, { viewerId: ctx.env.actorId, targetId: userId }),
    scopedDeciderForActor(ctx.db, {
      identity: ctx.env,
      nowMs,
      clientAtMs: nowMs,
    }),
  ]);
  const can = (key: AppGrantKey, sections?: PersonScope['sections']) =>
    decide(key, {
      person: { ...person, sections: { ...person.sections, ...sections } },
    }).allowed;
  return { can };
}

export const userActivityFeedRunner = implementQuery(userActivityFeed, {
  async run({ db, env }, { userId }) {
    const viewerId = env.actorId;
    const access = await activityAccess({ db, env }, userId);
    if (!access.can(PERMISSION.profileViewActivity)) {
      return { restricted: true, items: [] };
    }
    const [coreRows, matches, [lessons, puzzles]] = await fetchActivitySources(
      db,
      userId,
      {
        canMatches: access.can(PERMISSION.profileViewMatches),
        canFriends: access.can(PERMISSION.profileViewFriends),
        canPresence: access.can(PERMISSION.profileViewPresence),
      }
    );
    const combined = [
      ...mapCoreSocialToFeed(coreRows),
      ...mapMatchesToFeed(userId, matches),
      ...mapLessonsToFeed(lessons),
      ...mapPuzzlesToFeed(puzzles),
    ].sort(compareDescIso);
    const items = await attachReactions(
      db,
      viewerId,
      combined.slice(0, USER_ACTIVITY_FEED_LIMIT)
    );
    return { restricted: false, items };
  },
});

function friendRelationOf(
  fid: string,
  viewerId: string,
  sets: {
    readonly friends: ReadonlySet<string>;
    readonly outgoing: ReadonlySet<string>;
    readonly incoming: ReadonlySet<string>;
  }
): UserFriendEntry['relation'] {
  if (fid === viewerId) return 'self';
  if (sets.friends.has(fid)) return 'friend';
  if (sets.outgoing.has(fid)) return 'outgoing';
  if (sets.incoming.has(fid)) return 'incoming';
  return 'none';
}

function queryUserFriendRows(db: QueryDb, viewerId: string, userId: string) {
  return Promise.all([
    db.query(sql`
      WITH target_friends AS (
        SELECT user_high AS fid
        FROM friends_friendships
        WHERE user_low = ${userId} AND deleted_at IS NULL
        UNION ALL
        SELECT user_low AS fid
        FROM friends_friendships
        WHERE user_high = ${userId} AND deleted_at IS NULL
      ),
      blocked_users AS (
        SELECT blocked_id AS user_id
        FROM friends_blocks
        WHERE blocker_id = ${viewerId} AND deleted_at IS NULL
        UNION
        SELECT blocker_id AS user_id
        FROM friends_blocks
        WHERE blocked_id = ${viewerId} AND deleted_at IS NULL
      )
      SELECT tf.fid, p.username, p.avatar_config
      FROM target_friends AS tf
      INNER JOIN profile AS p ON p.id = tf.fid AND p.deleted_at IS NULL
      WHERE NOT EXISTS (
        SELECT 1 FROM blocked_users AS bu WHERE bu.user_id = p.id
      )
      ORDER BY p.username_norm ASC LIMIT ${USER_FRIENDS_LIST_LIMIT}
    `),
    db.query(sql`
      SELECT user_high AS fid
      FROM friends_friendships WHERE user_low = ${viewerId} AND deleted_at IS NULL
      UNION ALL
      SELECT user_low AS fid
      FROM friends_friendships WHERE user_high = ${viewerId} AND deleted_at IS NULL
    `),
    db.query(sql`
      SELECT from_user_id, to_user_id FROM friends_requests
      WHERE from_user_id = ${viewerId} AND status = 'pending' AND deleted_at IS NULL
      UNION
      SELECT from_user_id, to_user_id FROM friends_requests
      WHERE to_user_id = ${viewerId} AND status = 'pending' AND deleted_at IS NULL
    `),
  ]);
}

export const userFriendsListRunner = implementQuery(userFriendsList, {
  async run({ db, env }, { userId }) {
    const viewerId = env.actorId;
    const access = await activityAccess({ db, env }, userId);
    if (!access.can(PERMISSION.profileViewFriends)) {
      return { restricted: true, total: 0, friends: [] };
    }
    const [friendRows, viewerFriends, pendingReqs] = await queryUserFriendRows(
      db,
      viewerId,
      userId
    );
    const sets = {
      friends: new Set(viewerFriends.map((r) => String(r['fid'] ?? ''))),
      outgoing: new Set(
        pendingReqs
          .filter((r) => String(r['from_user_id'] ?? '') === viewerId)
          .map((r) => String(r['to_user_id'] ?? ''))
      ),
      incoming: new Set(
        pendingReqs
          .filter((r) => String(r['to_user_id'] ?? '') === viewerId)
          .map((r) => String(r['from_user_id'] ?? ''))
      ),
    };
    const friends: UserFriendEntry[] = friendRows.map((row) => {
      const fid = String(row['fid'] ?? '');
      return {
        userId: fid,
        username: writtenText('username', row['username']),
        avatarConfig: row['avatar_config'] ?? null,
        isMutual: fid !== viewerId && sets.friends.has(fid),
        relation: friendRelationOf(fid, viewerId, sets),
        liveSpaceId: null,
        liveSpaceTitle: null,
      };
    });
    return { restricted: false, total: friends.length, friends };
  },
});
