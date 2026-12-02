import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import { z } from 'zod';

const MembershipRowSchema = z.looseObject({
  id: z.string(),
  space_id: z.string(),
  user_id: z.string(),
  deleted_at: z.string().nullable(),
});

const SpaceRowSchema = z.looseObject({
  id: z.string(),
  title: z.string(),
  owner_id: z.string(),
  deleted_at: z.string().nullable(),
});

const FriendRowSchema = z.looseObject({ friend_id: z.string() });

type SpaceRow = z.output<typeof SpaceRowSchema>;
type Db = QueryCtx['db'];

function dedupeSpacesById(rows: readonly SpaceRow[]): SpaceRow[] {
  const byId = new Map<string, SpaceRow>();
  for (const row of rows) {
    if (!byId.has(row.id)) byId.set(row.id, row);
  }
  return [...byId.values()].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  );
}

async function friendPeerIds(db: Db, actorId: string): Promise<string[]> {
  const friendPeers = z.array(FriendRowSchema).parse(
    await db.query(sql`
      SELECT CASE
        WHEN user_low = ${actorId} THEN user_high
        ELSE user_low
      END AS friend_id
      FROM friends_friendships
      WHERE user_low = ${actorId} OR user_high = ${actorId}
    `)
  );
  return [
    ...new Set(
      friendPeers
        .map((r) => r.friend_id)
        .filter((id) => id.length > 0 && id !== actorId)
    ),
  ];
}

async function loadMemberSpaces(
  db: Db,
  liveSpaceIds: readonly string[]
): Promise<{
  readonly spaces: SpaceRow[];
  readonly notes: readonly Record<string, unknown>[];
}> {
  if (liveSpaceIds.length === 0) return { spaces: [], notes: [] };
  const idList = join(liveSpaceIds);
  const spaces = z.array(SpaceRowSchema).parse(
    await db.query(sql`
      SELECT id, title, owner_id, deleted_at FROM spaces
      WHERE id IN (${idList})
      ORDER BY id ASC
    `)
  );
  const notes = await db.query(sql`
    SELECT id, folder_id, space_id, title, body, owner_id, deleted_at
    FROM notes
    WHERE space_id IN (${idList})
    ORDER BY id ASC
  `);
  return { spaces, notes };
}

async function loadFriendSpaces(
  db: Db,
  peerIds: readonly string[]
): Promise<SpaceRow[]> {
  if (peerIds.length === 0) return [];
  return z.array(SpaceRowSchema).parse(
    await db.query(sql`
      SELECT id, title, owner_id, deleted_at FROM spaces
      WHERE owner_id IN (${join(peerIds)})
      ORDER BY id ASC
    `)
  );
}

export const spaceMembershipQuery = defineQuery({
  name: 'spaceMembership',
  limit: 500,
  async run({ db, env }) {
    const memberships = z.array(MembershipRowSchema).parse(
      await db.query(sql`
        SELECT id, space_id, user_id, deleted_at FROM spaces_users
        WHERE user_id = ${env.actorId}
        ORDER BY id ASC
`)
    );
    const liveSpaceIds = memberships
      .filter((row) => row.deleted_at === null)
      .map((row) => row.space_id);
    const peerIds = await friendPeerIds(db, env.actorId);
    const member = await loadMemberSpaces(db, liveSpaceIds);
    const friendSpaces = await loadFriendSpaces(db, peerIds);
    return {
      spaces: dedupeSpacesById([...member.spaces, ...friendSpaces]),
      spaces_users: memberships,
      notes: member.notes,
    };
  },
});

export const SPACE_MEMBERSHIP_SESSION = {
  name: 'spaceMembership',
  params: {},
} as const;

export const openSpaceSessionsQuery = defineQuery({
  name: 'openSpaceSessions',
  limit: 20,
  async run({ db, env }) {
    const rows = await db.query(sql`
      SELECT id, space_id, device_id, opened_at, deleted_at
      FROM spaces_open_sessions
      WHERE device_id = ${env.deviceId}
      ORDER BY id ASC
`);
    return { spaces_open_sessions: rows };
  },
});

export const OPEN_SPACE_SESSIONS_SESSION = {
  name: 'openSpaceSessions',
  params: {},
} as const;
