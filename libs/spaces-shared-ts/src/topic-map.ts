import type { ForeignTopicMap } from '@libs/sub-shared-ts/manifest';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  HeldRows,
  TopicMap,
  TopicMapCtx,
} from '@pkgs/sync-engine-shared-ts/topic-map';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';
import { isSpaceRowStopped } from './space-participation-policy';

function hostTopics(row: Record<string, unknown>): Topic[] {
  const out: Topic[] = [];
  for (const key of ['host_member_id', 'host_account_id'] as const) {
    const v = row[key];
    if (typeof v === 'string' && v.length > 0) out.push(`user:${v}`);
  }
  return out;
}

async function partyUserTopics(
  db: MutationDb,
  spaceId: string
): Promise<Topic[]> {
  const [rows, hosts] = await Promise.all([
    db.query(sql<{ readonly user_id: string }>`
      SELECT DISTINCT user_id FROM spaces_users
      WHERE space_id = ${spaceId}
    `),
    db.query(sql<{
      readonly host_member_id: string | null;
      readonly host_account_id: string | null;
    }>`
      SELECT host_member_id, host_account_id FROM spaces
      WHERE id = ${spaceId}
      LIMIT 1
    `),
  ]);
  const host = hosts[0];
  return [
    ...rows.map((r) => r.user_id),
    host?.host_member_id ?? '',
    host?.host_account_id ?? '',
  ]
    .filter((id) => id.length > 0)
    .map((id) => `user:${id}`);
}

async function hostFriendTopics(
  db: MutationDb,
  hostAccountId: string,
  hostMemberId: string
): Promise<Topic[]> {
  const hostIds = [
    ...new Set([hostAccountId, hostMemberId].filter((id) => id.length > 0)),
  ];
  if (hostIds.length === 0) {
    return [];
  }
  const [hostA, hostB] = hostIds;
  const rows = await db.query(sql<{
    readonly user_low: string;
    readonly user_high: string;
  }>`
    SELECT user_low, user_high
    FROM friends_friendships
    WHERE deleted_at IS NULL
      AND (
        user_low IN (${hostA}, ${hostB ?? hostA})
        OR user_high IN (${hostA}, ${hostB ?? hostA})
      )
  `);
  const topics: Topic[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    for (const hostId of hostIds) {
      const friendId =
        row.user_low === hostId
          ? row.user_high
          : row.user_high === hostId
            ? row.user_low
            : '';
      if (friendId.length > 0 && !seen.has(friendId)) {
        seen.add(friendId);
        topics.push(`user:${friendId}`);
      }
    }
  }
  return topics;
}

function spaceHasStopped(held: HeldRows, spaceId: string): boolean {
  return (held['spaces'] ?? []).some(
    (space) => space['id'] === spaceId && isSpaceRowStopped(space)
  );
}

export const SPACES_TOPIC_MAP = {
  spaces: {
    async topics(row, ctx, db) {
      const id = String(row['id'] ?? '');
      const base: Topic[] = [
        ...(id.length > 0 ? [`room:${id}`] : []),
        `user:${ctx.actorId}`,
        ...hostTopics(row),
      ];
      if (db === undefined) {
        return [...new Set(base)];
      }
      const friendPromise = hostFriendTopics(
        db,
        String(row['host_account_id'] ?? ''),
        String(row['host_member_id'] ?? '')
      );
      if (isSpaceRowStopped(row)) {
        const [friendTopics, party] = await Promise.all([
          friendPromise,
          partyUserTopics(db, id),
        ]);
        return [...new Set([...base, ...party, ...friendTopics])];
      }
      return [...new Set([...base, ...(await friendPromise)])];
    },
    subscribeTopics(row, ctx, held) {
      const id = String(row['id'] ?? '');
      if (
        id.length === 0 ||
        isSpaceRowStopped(row) ||
        row['deleted_at'] != null
      ) {
        return [];
      }
      const member = (held['spaces_users'] ?? []).some(
        (membership) =>
          membership['space_id'] === id &&
          membership['user_id'] === ctx.actorId &&
          membership['deleted_at'] == null
      );
      return member ? [`room:${id}`] : [];
    },
  },
  spaces_users: {
    topics(row) {
      const spaceId = String(row['space_id'] ?? '');
      const userId = String(row['user_id'] ?? '');
      const out: Topic[] = [];
      if (spaceId.length > 0) out.push(`room:${spaceId}`);
      if (userId.length > 0) out.push(`user:${userId}`);
      return out;
    },
    subscribeTopics(row, ctx, held) {
      if (row['user_id'] !== ctx.actorId) return [];
      const spaceId = String(row['space_id'] ?? '');
      if (spaceId.length === 0 || spaceHasStopped(held, spaceId)) return [];
      return [`room:${spaceId}`];
    },
  },
  spaces_open_sessions: {
    topics() {
      return [];
    },
    fallbackTopics() {
      return [];
    },
  },
} satisfies TopicMap;

type SpaceUserRow = {
  readonly space_id: string;
  readonly user_id: string;
};

function profileIdOf(row: QueryRow, ctx: TopicMapCtx): string {
  const value = row['id'];
  return typeof value === 'string' && value.length > 0 ? value : ctx.actorId;
}

async function openSpacesForUsers(
  db: MutationDb,
  ids: readonly string[]
): Promise<Map<string, Set<Topic>>> {
  const rows = await db.query(sql<SpaceUserRow>`
    SELECT id AS space_id, host_member_id AS user_id
    FROM spaces
    WHERE (stopped_at IS NULL AND ended_at IS NULL)
      AND deleted_at IS NULL
      AND host_member_id IN (${join(ids)})
    UNION
    SELECT id AS space_id, host_account_id AS user_id
    FROM spaces
    WHERE (stopped_at IS NULL AND ended_at IS NULL)
      AND deleted_at IS NULL
      AND host_account_id IN (${join(ids)})
    UNION
    SELECT su.space_id, su.user_id
    FROM spaces_users AS su
    INNER JOIN spaces AS s ON s.id = su.space_id
    WHERE su.deleted_at IS NULL
      AND (s.stopped_at IS NULL AND s.ended_at IS NULL)
      AND s.deleted_at IS NULL
      AND su.user_id IN (${join(ids)})
  `);
  const byUser = new Map<string, Set<Topic>>();
  for (const row of rows) {
    if (row.space_id.length === 0 || row.user_id.length === 0) continue;
    let topics = byUser.get(row.user_id);
    if (topics === undefined) {
      topics = new Set();
      byUser.set(row.user_id, topics);
    }
    topics.add(`room:${row.space_id}`);
  }
  return byUser;
}

async function profileSpaceTopicsByRow(
  rows: readonly QueryRow[],
  ctx: TopicMapCtx,
  db?: MutationDb
): Promise<readonly (readonly Topic[])[]> {
  if (db === undefined || rows.length === 0) return rows.map(() => []);
  const rowIds = rows.map((row) => profileIdOf(row, ctx));
  const ids = [...new Set(rowIds.filter((id) => id.length > 0))];
  if (ids.length === 0) return rows.map(() => []);
  const byUser = await openSpacesForUsers(db, ids);
  return rowIds.map((id) => [...(byUser.get(id) ?? [])]);
}

function isUserInHeldSpace(
  space: QueryRow,
  memberships: readonly QueryRow[],
  userId: string
): boolean {
  if (space['host_member_id'] === userId || space['host_account_id'] === userId)
    return true;
  const spaceId = space['id'];
  return memberships.some(
    (membership) =>
      membership['space_id'] === spaceId &&
      membership['user_id'] === userId &&
      membership['deleted_at'] == null
  );
}

function openSpaceId(space: QueryRow): string | null {
  if (isSpaceRowStopped(space) || space['deleted_at'] != null) return null;
  const id = space['id'];
  return typeof id === 'string' && id.length > 0 ? id : null;
}

function profileSpaceSubscribeTopics(
  row: QueryRow,
  ctx: TopicMapCtx,
  held: HeldRows
): readonly Topic[] {
  const profileId = profileIdOf(row, ctx);
  if (profileId.length === 0 || profileId === ctx.actorId) return [];
  const memberships = held['spaces_users'] ?? [];
  const topics: Topic[] = [];
  for (const space of held['spaces'] ?? []) {
    const spaceId = openSpaceId(space);
    if (spaceId === null) continue;
    if (
      isUserInHeldSpace(space, memberships, ctx.actorId) &&
      isUserInHeldSpace(space, memberships, profileId)
    ) {
      topics.push(`room:${spaceId}`);
    }
  }
  return topics;
}

export const SPACES_FOREIGN_TOPICS = {
  profile: {
    async topics(row, ctx, db) {
      return (await profileSpaceTopicsByRow([row], ctx, db))[0] ?? [];
    },
    topicsByRow: profileSpaceTopicsByRow,
    subscribeTopics: profileSpaceSubscribeTopics,
  },
} satisfies ForeignTopicMap;
