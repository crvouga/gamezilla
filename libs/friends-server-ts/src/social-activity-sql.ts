import { writtenText } from '@libs/moderation-shared-ts/user-written';
import type { ActivityFeedItem } from '@libs/profile-shared-ts/social-result-queries';
import sql, { type Sql } from '@pkgs/sql-root-shared-ts/sql';
import { wireInstant } from '@pkgs/sync-engine-results-shared-ts/result-values';

function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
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
    createdAt,
    lessonId: null,
    puzzleTitle: null,
    gameId: null,
    matchResult: null,
    relatedUserId: null,
    relatedUsername: null,
    spaceId: null,
    spaceTitle: null,
    reactions: [],
    myReaction: null,
  };
}

function friendActivity(userId: string): Sql<unknown> {
  return sql`, recent_friend_rows AS (
    SELECT f.id, f.created_at,
      CASE WHEN f.user_low = ${userId} THEN f.user_high ELSE f.user_low END AS friend_id,
      p.username AS friend_username
    FROM friends_friendships AS f
    LEFT JOIN profile AS p
      ON p.id = CASE WHEN f.user_low = ${userId} THEN f.user_high ELSE f.user_low END
    WHERE (f.user_low = ${userId} OR f.user_high = ${userId})
      AND f.deleted_at IS NULL
    ORDER BY f.created_at DESC, f.id ASC, p.id ASC
    LIMIT 8
  )`;
}

function spaceActivity(userId: string): Sql<unknown> {
  return sql`, hosted_spaces AS (
    SELECT id, title, created_at
    FROM spaces
    WHERE host_id = ${userId} AND deleted_at IS NULL
    ORDER BY created_at DESC, id ASC LIMIT 6
  ), joined_spaces AS (
    SELECT s.id, s.title, su.created_at
    FROM spaces_users AS su
    INNER JOIN spaces AS s ON s.id = su.space_id
    WHERE su.user_id = ${userId}
      AND su.joined = ${true}
      AND su.deleted_at IS NULL
      AND s.deleted_at IS NULL
      AND s.host_id != ${userId}
    ORDER BY su.created_at DESC, su.id ASC, s.id ASC LIMIT 6
  )`;
}

function friendRows(): Sql<unknown> {
  return sql`UNION ALL
    SELECT 'friendship' AS src, id, created_at, friend_id AS related_id, friend_username AS related_name
    FROM recent_friend_rows`;
}

function spaceRows(): Sql<unknown> {
  return sql`UNION ALL
    SELECT 'space' AS src, id, created_at, id AS related_id, title AS related_name
    FROM hosted_spaces
    UNION ALL
    SELECT 'space_joined' AS src, id, created_at, id AS related_id, title AS related_name
    FROM joined_spaces`;
}

function userJoined(userId: string): Sql<unknown> {
  return sql`user_joined AS (
    SELECT id, created_at
    FROM profile
    WHERE id = ${userId} AND deleted_at IS NULL
    LIMIT 1
  )`;
}

function activityQuery(
  userId: string,
  flags: { readonly canFriends: boolean; readonly canPresence: boolean }
): Sql<unknown> {
  if (flags.canFriends && flags.canPresence) {
    return sql`WITH ${userJoined(userId)} ${friendActivity(userId)} ${spaceActivity(userId)}
      SELECT 'joined' AS src, id, created_at, NULL AS related_id, NULL AS related_name FROM user_joined
      ${friendRows()} ${spaceRows()}`;
  }
  if (flags.canFriends) {
    return sql`WITH ${userJoined(userId)} ${friendActivity(userId)}
      SELECT 'joined' AS src, id, created_at, NULL AS related_id, NULL AS related_name FROM user_joined
      ${friendRows()}`;
  }
  if (flags.canPresence) {
    return sql`WITH ${userJoined(userId)} ${spaceActivity(userId)}
      SELECT 'joined' AS src, id, created_at, NULL AS related_id, NULL AS related_name FROM user_joined
      ${spaceRows()}`;
  }
  return sql`WITH ${userJoined(userId)}
    SELECT 'joined' AS src, id, created_at, NULL AS related_id, NULL AS related_name FROM user_joined`;
}

export function coreSocialActivitySql(
  userId: string,
  flags: {
    readonly canFriends: boolean;
    readonly canPresence: boolean;
  }
): Sql<unknown> {
  return activityQuery(userId, flags);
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
    ORDER BY created_at DESC, id ASC LIMIT 10
  `;
}

export function userLessonsSql(userId: string): Sql<unknown> {
  return sql`
    SELECT id, game_id, lesson_id, created_at
    FROM game_lesson_completions
    WHERE owner_id = ${userId} AND deleted_at IS NULL
    ORDER BY created_at DESC, id ASC LIMIT 10
  `;
}

export function userPuzzlesSql(userId: string): Sql<unknown> {
  return sql`
    WITH content_solves AS (
      SELECT c.id, c.created_at, r.game_id, r.title
      FROM puzzle_content_completions AS c
      LEFT JOIN puzzle_content_revisions AS r ON r.id = c.puzzle_revision_id
      WHERE c.owner_id = ${userId} AND c.deleted_at IS NULL
      ORDER BY c.created_at DESC, c.id ASC, r.id ASC LIMIT 10
    ),
    content_pubs AS (
      SELECT p.id, p.published_at AS created_at, p.game_id, r.title
      FROM puzzle_content_publications AS p
      LEFT JOIN puzzle_content_revisions AS r ON r.id = p.published_revision_id
      WHERE p.owner_id = ${userId} AND p.status = 'published' AND p.deleted_at IS NULL
      ORDER BY p.published_at DESC, p.id ASC, r.id ASC LIMIT 6
    ),
    chess_solves AS (
      SELECT e.id, e."at" AS created_at, 'chess' AS game_id, NULL AS title
      FROM chess_puzzle_rating_events AS e
      WHERE e.owner_id = ${userId} AND e.outcome = 'solved' AND e.deleted_at IS NULL
      ORDER BY e."at" DESC, e.id ASC LIMIT 10
    )
    SELECT 'puzzle' AS src, id, created_at, game_id, title FROM content_solves
    UNION ALL
    SELECT 'publication' AS src, id, created_at, game_id, title FROM content_pubs
    UNION ALL
    SELECT 'chess_puzzle' AS src, id, created_at, game_id, title FROM chess_solves
  `;
}

function mapCoreRow(row: Record<string, unknown>): ActivityFeedItem | null {
  const src = String(row['src'] ?? '');
  const rawId = String(row['id'] ?? '');
  const createdAt = wireInstant(row['created_at']);
  if (src === 'joined') {
    return emptyItem(`joined:${rawId}`, 'joined', createdAt);
  }
  if (src === 'friendship') {
    return {
      ...emptyItem(`friendship:${rawId}`, 'friendship', createdAt),
      relatedUserId: strOrNull(row['related_id']),
      relatedUsername: writtenText('username', row['related_name']),
    };
  }
  if (src === 'space' || src === 'space_joined') {
    return {
      ...emptyItem(`${src}:${rawId}`, src, createdAt),
      spaceId: rawId,
      spaceTitle: writtenText('spaceTitle', row['related_name']),
    };
  }
  return null;
}

export function mapCoreSocialToFeed(
  rows: readonly Record<string, unknown>[]
): ActivityFeedItem[] {
  const items: ActivityFeedItem[] = [];
  for (const row of rows) {
    const mapped = mapCoreRow(row);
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
    lessonId: strOrNull(row['lesson_id']),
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
    const puzzleTitle = writtenText('puzzleTitle', row['title']);
    if (src === 'publication') {
      items.push({
        ...emptyItem(`publication:${rawId}`, 'publication', createdAt),
        gameId,
        puzzleTitle,
      });
    } else if (src === 'puzzle' || src === 'chess_puzzle') {
      items.push({
        ...emptyItem(`${src}:${rawId}`, 'puzzle', createdAt),
        gameId,
        puzzleTitle,
      });
    }
  }
  return items;
}
