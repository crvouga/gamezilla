import type { ForeignTopicMap } from '@libs/sub-shared-ts/manifest';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  TopicMap,
  TopicMapCtx,
} from '@pkgs/sync-engine-shared-ts/topic-map';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';

type FriendshipPair = {
  readonly user_low: string;
  readonly user_high: string;
};

function profileIdOf(row: QueryRow, ctx: TopicMapCtx): string {
  const value = row['id'];
  return typeof value === 'string' && value.length > 0 ? value : ctx.actorId;
}

function addFriendTopic(
  byUser: Map<string, Set<string>>,
  ownerId: string,
  friendId: string
): void {
  if (ownerId.length === 0 || friendId.length === 0) return;
  let topics = byUser.get(ownerId);
  if (topics === undefined) {
    topics = new Set();
    byUser.set(ownerId, topics);
  }
  topics.add(`user:${friendId}`);
}

async function profileFriendTopicsByRow(
  rows: readonly QueryRow[],
  ctx: TopicMapCtx,
  db?: MutationDb
): Promise<readonly (readonly string[])[]> {
  if (db === undefined || rows.length === 0) return rows.map(() => []);
  const rowIds = rows.map((row) => profileIdOf(row, ctx));
  const ids = [...new Set(rowIds.filter((id) => id.length > 0))];
  if (ids.length === 0) return rows.map(() => []);
  const pairs = await db.query(sql<FriendshipPair>`
    SELECT user_low, user_high
    FROM friends_friendships
    WHERE deleted_at IS NULL
      AND (user_low IN (${join(ids)}) OR user_high IN (${join(ids)}))
  `);
  const wanted = new Set(ids);
  const byUser = new Map<string, Set<string>>();
  for (const pair of pairs) {
    if (wanted.has(pair.user_low)) {
      addFriendTopic(byUser, pair.user_low, pair.user_high);
    }
    if (wanted.has(pair.user_high)) {
      addFriendTopic(byUser, pair.user_high, pair.user_low);
    }
  }
  return rowIds.map((id) => [...(byUser.get(id) ?? [])]);
}

export const FRIENDS_FOREIGN_TOPICS = {
  profile: {
    async topics(row, ctx, db) {
      return (await profileFriendTopicsByRow([row], ctx, db))[0] ?? [];
    },
    topicsByRow: profileFriendTopicsByRow,
  },
} satisfies ForeignTopicMap;

export const FRIENDS_TOPIC_MAP = {
  friends_friendships: {
    topics(row) {
      return [
        `user:${String(row['user_low'])}`,
        `user:${String(row['user_high'])}`,
      ];
    },
  },
  friends_requests: {
    topics(row) {
      return [
        `user:${String(row['from_user_id'])}`,
        `user:${String(row['to_user_id'])}`,
      ];
    },
  },
  friends_blocks: {
    topics(row) {
      return [
        `user:${String(row['blocker_id'])}`,
        `user:${String(row['blocked_id'])}`,
      ];
    },
  },
} satisfies TopicMap;
