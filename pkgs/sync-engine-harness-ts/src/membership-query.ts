import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';

type Db = QueryCtx['db'];

function textColumn(row: QueryRow, column: string): string {
  const value = row[column];
  if (typeof value !== 'string') {
    throw new Error(`membership query expected text column ${column}`);
  }
  return value;
}

function nullableTextColumn(row: QueryRow, column: string): string | null {
  if (row[column] === null) return null;
  return textColumn(row, column);
}

function dedupeSpacesById(rows: readonly QueryRow[]): QueryRow[] {
  const byId = new Map<string, QueryRow>();
  for (const row of rows) {
    const id = textColumn(row, 'id');
    if (!byId.has(id)) byId.set(id, row);
  }
  return [...byId.values()].sort((a, b) => {
    const aId = textColumn(a, 'id');
    const bId = textColumn(b, 'id');
    return aId < bId ? -1 : aId > bId ? 1 : 0;
  });
}

async function loadMemberships(db: Db, actorId: string): Promise<QueryRow[]> {
  return db.query(sql`
      SELECT id, space_id, user_id, deleted_at FROM spaces_users
      WHERE user_id = ${actorId}
      ORDER BY id ASC
`);
}

function liveSpaceIdsOf(memberships: readonly QueryRow[]): string[] {
  return memberships
    .filter((row) => nullableTextColumn(row, 'deleted_at') === null)
    .map((row) => textColumn(row, 'space_id'));
}

async function friendPeerIds(db: Db, actorId: string): Promise<string[]> {
  const friendPeers = await db.query(sql`
      SELECT CASE
        WHEN user_low = ${actorId} THEN user_high
        ELSE user_low
      END AS friend_id
      FROM friends_friendships
      WHERE user_low = ${actorId} OR user_high = ${actorId}
    `);
  return [
    ...new Set(
      friendPeers
        .map((row) => textColumn(row, 'friend_id'))
        .filter((id) => id.length > 0 && id !== actorId)
    ),
  ];
}

async function loadLiveMemberSpaces(
  db: Db,
  liveSpaceIds: string[]
): Promise<{ readonly memberSpaces: QueryRow[]; readonly notes: QueryRow[] }> {
  if (liveSpaceIds.length === 0) return { memberSpaces: [], notes: [] };
  const idList = join(liveSpaceIds);
  const memberSpaces = await db.query(sql`
        SELECT id, title, owner_id, deleted_at FROM spaces
        WHERE id IN (${idList})
        ORDER BY id ASC
      `);
  const notes = await db.query(sql`
        SELECT id, folder_id, space_id, title, body, owner_id, deleted_at
        FROM notes
        WHERE space_id IN (${idList})
        ORDER BY id ASC
      `);
  return { memberSpaces, notes };
}

async function loadFriendSpaces(
  db: Db,
  peerIds: string[]
): Promise<QueryRow[]> {
  if (peerIds.length === 0) return [];
  return db.query(sql`
        SELECT id, title, owner_id, deleted_at FROM spaces
        WHERE owner_id IN (${join(peerIds)})
        ORDER BY id ASC
      `);
}

export const spaceMembershipQuery = defineQuery({
  name: 'spaceMembership',
  limit: 500,
  async run({ db, env }) {
    const memberships = await loadMemberships(db, env.actorId);
    const peerIds = await friendPeerIds(db, env.actorId);
    const { memberSpaces, notes } = await loadLiveMemberSpaces(
      db,
      liveSpaceIdsOf(memberships)
    );
    const friendSpaces = await loadFriendSpaces(db, peerIds);
    return {
      spaces: dedupeSpacesById([...memberSpaces, ...friendSpaces]),
      spaces_users: memberships,
      notes,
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
    const rows = await db.query(sql<{
      id: string;
      space_id: string;
      device_id: string;
      opened_at: string;
      deleted_at: string | null;
    }>`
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
