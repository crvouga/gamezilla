import type { ActivityFeedItem } from '@libs/profile-shared-ts/social-result-queries';
import {
  type ActivityPostKind,
  canViewByVisibility,
  type VisibilityLevel,
} from '@libs/profile-shared-ts/social-types';
import sql, { join, type Sql } from '@pkgs/sql-root-shared-ts/sql';
import { wireInstant } from '@pkgs/sync-engine-results-shared-ts/result-values';

function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function asPostKind(raw: unknown): ActivityPostKind {
  if (raw === 'lfg' || raw === 'milestone') return raw;
  return 'status';
}

function asVisibility(raw: unknown): VisibilityLevel {
  if (raw === 'friends' || raw === 'nobody') return raw;
  return 'everyone';
}

export function emptyItem(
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

function appendFriendshipBranch(
  userId: string,
  ctes: Sql<unknown>[],
  branches: Sql<unknown>[]
): void {
  ctes.push(sql`recent_friendships AS (
    SELECT id, created_at, user_high AS friend_id
    FROM friends_friendships
    WHERE user_low = ${userId} AND deleted_at IS NULL
    UNION ALL
    SELECT id, created_at, user_low AS friend_id
    FROM friends_friendships
    WHERE user_high = ${userId} AND deleted_at IS NULL
  )`);
  ctes.push(sql`recent_friend_rows AS (
    SELECT rf.id, rf.created_at, rf.friend_id, p.username AS friend_username
    FROM recent_friendships AS rf
    LEFT JOIN profile AS p ON p.id = rf.friend_id
    ORDER BY rf.created_at DESC LIMIT 8
  )`);
  branches.push(sql`SELECT 'friendship' AS src, id, created_at, NULL AS body,
      NULL AS kind, NULL AS game_id, NULL AS visibility,
      friend_id AS related_id, friend_username AS related_name
    FROM recent_friend_rows`);
}

function appendSpaceBranches(
  userId: string,
  ctes: Sql<unknown>[],
  branches: Sql<unknown>[]
): void {
  ctes.push(sql`hosted_spaces AS (
    SELECT id, title, created_at
    FROM spaces
    WHERE host_id = ${userId} AND deleted_at IS NULL
    ORDER BY created_at DESC LIMIT 6
  )`);
  ctes.push(sql`joined_spaces AS (
    SELECT s.id, s.title, su.created_at
    FROM spaces_users AS su
    INNER JOIN spaces AS s ON s.id = su.space_id
    WHERE su.user_id = ${userId}
      AND su.joined = ${true}
      AND su.deleted_at IS NULL
      AND s.deleted_at IS NULL
      AND s.host_id != ${userId}
    ORDER BY su.created_at DESC LIMIT 6
  )`);
  branches.push(sql`SELECT 'space' AS src, id, created_at, NULL AS body,
      NULL AS kind, NULL AS game_id, NULL AS visibility,
      id AS related_id, title AS related_name
    FROM hosted_spaces`);
  branches.push(sql`SELECT 'space_joined' AS src, id, created_at, NULL AS body,
      NULL AS kind, NULL AS game_id, NULL AS visibility,
      id AS related_id, title AS related_name
    FROM joined_spaces`);
}

export function coreSocialActivitySql(
  userId: string,
  flags: {
    readonly canFriends: boolean;
    readonly canPresence: boolean;
  }
): Sql<unknown> {
  const ctes: Sql<unknown>[] = [
    sql`recent_posts AS (
      SELECT id, body, kind, game_id, visibility, created_at
      FROM profile_activity_posts
      WHERE author_id = ${userId} AND deleted_at IS NULL
      ORDER BY created_at DESC LIMIT 15
    )`,
    sql`user_joined AS (
      SELECT id, created_at
      FROM profile
      WHERE id = ${userId} AND deleted_at IS NULL
      LIMIT 1
    )`,
  ];
  const branches: Sql<unknown>[] = [
    sql`SELECT 'post' AS src, id, created_at, body, kind, game_id, visibility,
        NULL AS related_id, NULL AS related_name
      FROM recent_posts`,
    sql`SELECT 'joined' AS src, id, created_at, NULL AS body, NULL AS kind,
        NULL AS game_id, NULL AS visibility, NULL AS related_id, NULL AS related_name
      FROM user_joined`,
  ];
  if (flags.canFriends) appendFriendshipBranch(userId, ctes, branches);
  if (flags.canPresence) appendSpaceBranches(userId, ctes, branches);
  return sql`WITH ${join(ctes, ', ')} ${join(branches, ' UNION ALL ')}`;
}

export function userMatchesSql(userId: string): Sql<unknown> {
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

export function userLessonsSql(userId: string): Sql<unknown> {
  return sql`
    SELECT id, game_id, lesson_id, created_at
    FROM game_lesson_completions
    WHERE owner_id = ${userId} AND deleted_at IS NULL
    ORDER BY created_at DESC LIMIT 10
  `;
}

export function userPuzzlesSql(userId: string): Sql<unknown> {
  return sql`
    WITH content_solves AS (
      SELECT c.id, c.created_at, r.game_id, r.title
      FROM puzzle_content_completions AS c
      LEFT JOIN puzzle_content_revisions AS r ON r.id = c.puzzle_revision_id
      WHERE c.owner_id = ${userId} AND c.deleted_at IS NULL
      ORDER BY c.created_at DESC LIMIT 10
    ),
    content_pubs AS (
      SELECT p.id, p.published_at AS created_at, p.game_id, r.title
      FROM puzzle_content_publications AS p
      LEFT JOIN puzzle_content_revisions AS r ON r.id = p.published_revision_id
      WHERE p.owner_id = ${userId} AND p.status = 'published' AND p.deleted_at IS NULL
      ORDER BY p.published_at DESC LIMIT 6
    ),
    chess_solves AS (
      SELECT e.id, e.at AS created_at, 'chess' AS game_id, NULL AS title
      FROM chess_puzzle_rating_events AS e
      WHERE e.owner_id = ${userId} AND e.outcome = 'solved' AND e.deleted_at IS NULL
      ORDER BY e.at DESC LIMIT 10
    )
    SELECT 'puzzle' AS src, id, created_at, game_id, title FROM content_solves
    UNION ALL
    SELECT 'publication' AS src, id, created_at, game_id, title FROM content_pubs
    UNION ALL
    SELECT 'chess_puzzle' AS src, id, created_at, game_id, title FROM chess_solves
  `;
}

function mapPostRow(
  row: Record<string, unknown>,
  relation: 'self' | 'friend' | 'other',
  accountPrivate: boolean
): ActivityFeedItem | null {
  if (
    !canViewByVisibility(
      asVisibility(row['visibility']),
      relation,
      accountPrivate
    )
  ) {
    return null;
  }
  const rawId = String(row['id'] ?? '');
  return {
    ...emptyItem(`post:${rawId}`, 'post', wireInstant(row['created_at'])),
    postKind: asPostKind(row['kind']),
    body: strOrNull(row['body']) ?? '',
    gameId: strOrNull(row['game_id']),
    canDelete: relation === 'self',
  };
}

function mapCoreRow(
  row: Record<string, unknown>,
  relation: 'self' | 'friend' | 'other',
  accountPrivate: boolean
): ActivityFeedItem | null {
  const src = String(row['src'] ?? '');
  if (src === 'post') {
    return mapPostRow(row, relation, accountPrivate);
  }
  const rawId = String(row['id'] ?? '');
  const createdAt = wireInstant(row['created_at']);
  if (src === 'joined') {
    return emptyItem(`joined:${rawId}`, 'joined', createdAt);
  }
  if (src === 'friendship') {
    return {
      ...emptyItem(`friendship:${rawId}`, 'friendship', createdAt),
      relatedUserId: strOrNull(row['related_id']),
      relatedUsername: strOrNull(row['related_name']),
    };
  }
  if (src === 'space' || src === 'space_joined') {
    return {
      ...emptyItem(`${src}:${rawId}`, src, createdAt),
      spaceId: rawId,
      spaceTitle: strOrNull(row['related_name']) ?? '',
    };
  }
  return null;
}

export function mapCoreSocialToFeed(
  rows: readonly Record<string, unknown>[],
  relation: 'self' | 'friend' | 'other',
  accountPrivate: boolean
): ActivityFeedItem[] {
  const items: ActivityFeedItem[] = [];
  for (const row of rows) {
    const mapped = mapCoreRow(row, relation, accountPrivate);
    if (mapped !== null) items.push(mapped);
  }
  return items;
}

export function mapLessonsToFeed(
  rows: readonly Record<string, unknown>[]
): ActivityFeedItem[] {
  return rows.map((row) => ({
    ...emptyItem(
      `lesson:${String(row['id'] ?? '')}`,
      'lesson',
      wireInstant(row['created_at'])
    ),
    gameId: strOrNull(row['game_id']),
    body: strOrNull(row['lesson_id']),
  }));
}

export function mapPuzzlesToFeed(
  rows: readonly Record<string, unknown>[]
): ActivityFeedItem[] {
  const items: ActivityFeedItem[] = [];
  for (const row of rows) {
    const src = String(row['src'] ?? '');
    const rawId = String(row['id'] ?? '');
    const createdAt = wireInstant(row['created_at']);
    const gameId = strOrNull(row['game_id']);
    const title = strOrNull(row['title']);
    if (src === 'publication') {
      items.push({
        ...emptyItem(`publication:${rawId}`, 'publication', createdAt),
        gameId,
        body: title,
      });
    } else if (src === 'puzzle' || src === 'chess_puzzle') {
      items.push({
        ...emptyItem(`${src}:${rawId}`, 'puzzle', createdAt),
        gameId,
        body: title,
      });
    }
  }
  return items;
}
