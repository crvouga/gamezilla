import {
  type ActivityFeedItem,
  USER_ACTIVITY_FEED_LIMIT,
  USER_FRIENDS_LIST_LIMIT,
  type UserFriendEntry,
  userActivityFeed,
  userFriendsList,
} from '@libs/profile-shared-ts/social-result-queries';
import {
  type ActivityPostKind,
  canViewByVisibility,
  type ReactionEmoji,
  type VisibilityLevel,
} from '@libs/profile-shared-ts/social-types';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { wireInstant } from '@pkgs/sync-engine-results-shared-ts/result-values';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import { rowsOrEmpty } from './missing-relation';
import {
  isBlockedEitherWay,
  loadPrivacySettings,
  viewerRelation,
} from './social-privacy-db';

type QueryDb = QueryCtx['db'];

function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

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

function asPostKind(raw: unknown): ActivityPostKind {
  if (raw === 'lfg' || raw === 'milestone') return raw;
  return 'status';
}

function asVisibility(raw: unknown): VisibilityLevel {
  if (raw === 'friends' || raw === 'nobody') return raw;
  return 'everyone';
}

function emptyItem(
  id: string,
  kind: ActivityFeedItem['kind'],
  createdAt: string
): ActivityFeedItem {
  return {
    id,
    targetKey: id,
    kind,
    postKind: null,
    createdAt,
    body: null,
    gameId: null,
    matchResult: null,
    relatedUserId: null,
    relatedUsername: null,
    spaceId: null,
    spaceTitle: null,
    canDelete: false,
    reactions: [],
    myReaction: null,
  };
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

function mapPostsToFeed(
  posts: readonly Record<string, unknown>[],
  relation: 'self' | 'friend' | 'other',
  accountPrivate: boolean
): ActivityFeedItem[] {
  const items: ActivityFeedItem[] = [];
  for (const post of posts) {
    if (
      !canViewByVisibility(
        asVisibility(post['visibility']),
        relation,
        accountPrivate
      )
    ) {
      continue;
    }
    const id = `post:${String(post['id'] ?? '')}`;
    items.push({
      ...emptyItem(id, 'post', wireInstant(post['created_at'])),
      postKind: asPostKind(post['kind']),
      body: strOrNull(post['body']) ?? '',
      gameId: strOrNull(post['game_id']),
      canDelete: relation === 'self',
    });
  }
  return items;
}

function mapEventsToFeed(
  userId: string,
  matches: readonly Record<string, unknown>[],
  friendships: readonly Record<string, unknown>[],
  spaces: readonly Record<string, unknown>[]
): ActivityFeedItem[] {
  const matchItems = matches.map((match) => ({
    ...emptyItem(
      `match:${String(match['id'] ?? '')}`,
      'match',
      wireInstant(match['created_at'])
    ),
    matchResult: matchResultOf(match, userId),
  }));
  const friendItems = friendships.map((f) => ({
    ...emptyItem(
      `friendship:${String(f['id'] ?? '')}`,
      'friendship',
      wireInstant(f['created_at'])
    ),
    relatedUserId: strOrNull(f['friend_id']),
    relatedUsername: strOrNull(f['friend_username']),
  }));
  const spaceItems = spaces.map((sp) => {
    const rawId = String(sp['id'] ?? '');
    return {
      ...emptyItem(`space:${rawId}`, 'space', wireInstant(sp['created_at'])),
      spaceId: rawId,
      spaceTitle: strOrNull(sp['title']) ?? '',
    };
  });
  return [...matchItems, ...friendItems, ...spaceItems];
}

function userMatchesSql(userId: string) {
  return sql`
    WITH user_matches AS (
      SELECT id, outcome, white_id, black_id, red_id, blue_id, created_at
      FROM chess_multiplayer_games
      WHERE white_id = ${userId} AND outcome IN ('white', 'black', 'red', 'blue', 'draw') AND deleted_at IS NULL
      UNION
      SELECT id, outcome, white_id, black_id, red_id, blue_id, created_at
      FROM chess_multiplayer_games
      WHERE black_id = ${userId} AND outcome IN ('white', 'black', 'red', 'blue', 'draw') AND deleted_at IS NULL
      UNION
      SELECT id, outcome, white_id, black_id, red_id, blue_id, created_at
      FROM chess_multiplayer_games
      WHERE red_id = ${userId} AND outcome IN ('white', 'black', 'red', 'blue', 'draw') AND deleted_at IS NULL
      UNION
      SELECT id, outcome, white_id, black_id, red_id, blue_id, created_at
      FROM chess_multiplayer_games
      WHERE blue_id = ${userId} AND outcome IN ('white', 'black', 'red', 'blue', 'draw') AND deleted_at IS NULL
    )
    SELECT id, outcome, white_id, black_id, red_id, blue_id, created_at
    FROM user_matches
    ORDER BY created_at DESC LIMIT 10
  `;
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
    db.query(sql`
      SELECT id, body, kind, game_id, visibility, created_at
      FROM profile_activity_posts WHERE author_id = ${userId} AND deleted_at IS NULL
      ORDER BY created_at DESC LIMIT 15
    `),
    flags.canMatches
      ? rowsOrEmpty(db, userMatchesSql(userId))
      : Promise.resolve([]),
    flags.canFriends
      ? db.query(sql`
          WITH recent_friendships AS (
            SELECT id, created_at, user_high AS friend_id
            FROM friends_friendships
            WHERE user_low = ${userId} AND deleted_at IS NULL
            UNION ALL
            SELECT id, created_at, user_low AS friend_id
            FROM friends_friendships
            WHERE user_high = ${userId} AND deleted_at IS NULL
          )
          SELECT rf.id, rf.created_at, rf.friend_id, p.username AS friend_username
          FROM recent_friendships AS rf
          LEFT JOIN profile AS p ON p.id = rf.friend_id
          ORDER BY rf.created_at DESC LIMIT 8
        `)
      : Promise.resolve([]),
    flags.canPresence
      ? db.query(sql`
          SELECT id, title, created_at FROM spaces
          WHERE host_id = ${userId} AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 6
        `)
      : Promise.resolve([]),
  ]);
}

function compareDescIso(a: ActivityFeedItem, b: ActivityFeedItem): number {
  if (b.createdAt < a.createdAt) return -1;
  if (b.createdAt > a.createdAt) return 1;
  return 0;
}

export const userActivityFeedRunner = implementQuery(userActivityFeed, {
  authorize: async (ctx) => ctx.env.actorId.length > 0,
  async run({ db, env }, { userId }) {
    const viewerId = env.actorId;
    if (await isBlockedEitherWay(db, viewerId, userId)) {
      return { restricted: true, items: [] };
    }
    const relation = await viewerRelation(db, viewerId, userId);
    const privacy = await loadPrivacySettings(db, userId);
    if (
      !canViewByVisibility(
        privacy.activityVisibility,
        relation,
        privacy.accountPrivate
      )
    ) {
      return { restricted: true, items: [] };
    }
    const [posts, matches, friendships, spaces] = await fetchActivitySources(
      db,
      userId,
      {
        canMatches: canViewByVisibility(
          privacy.matchesVisibility,
          relation,
          privacy.accountPrivate
        ),
        canFriends: canViewByVisibility(
          privacy.friendsVisibility,
          relation,
          privacy.accountPrivate
        ),
        canPresence: canViewByVisibility(
          privacy.presenceVisibility,
          relation,
          privacy.accountPrivate
        ),
      }
    );
    const combined = [
      ...mapPostsToFeed(posts, relation, privacy.accountPrivate),
      ...mapEventsToFeed(userId, matches, friendships, spaces),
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
      SELECT tf.fid, p.username, p.avatar_config, d.display_name
      FROM target_friends AS tf
      INNER JOIN profile AS p ON p.id = tf.fid AND p.deleted_at IS NULL
      LEFT JOIN profile_details AS d ON d.owner_id = p.id AND d.deleted_at IS NULL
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
  authorize: async (ctx) => ctx.env.actorId.length > 0,
  async run({ db, env }, { userId }) {
    const viewerId = env.actorId;
    if (await isBlockedEitherWay(db, viewerId, userId)) {
      return { restricted: true, total: 0, friends: [] };
    }
    const relation = await viewerRelation(db, viewerId, userId);
    const privacy = await loadPrivacySettings(db, userId);
    if (
      !canViewByVisibility(
        privacy.friendsVisibility,
        relation,
        privacy.accountPrivate
      )
    ) {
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
        username: strOrNull(row['username']),
        displayName: strOrNull(row['display_name']),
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
