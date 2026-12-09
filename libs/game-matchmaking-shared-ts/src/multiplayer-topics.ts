import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { TopicMapCtx } from '@pkgs/sync-engine-shared-ts/topic-map';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';

type ActiveMatchPeersRow = {
  readonly owner_id: string;
  readonly white_id: string | null;
  readonly black_id: string | null;
  readonly red_id: string | null;
  readonly blue_id: string | null;
};

export async function multiplayerTopics(
  owners: readonly string[],
  db?: MutationDb
): Promise<readonly Topic[]> {
  return present(
    (await multiplayerTopicsByRow([owners], db))[0],
    '(await multiplayerTopicsByRow([owners], db))[0]'
  );
}

export async function multiplayerTopicsByRow(
  ownersByRow: readonly (readonly string[])[],
  db?: MutationDb
): Promise<readonly (readonly Topic[])[]> {
  const people = ownersByRow.map((owners) => [
    ...new Set(owners.filter((id) => id.length > 0)),
  ]);
  const ids = [...new Set(people.flat())];
  const spaces =
    db === undefined || ids.length === 0
      ? []
      : await db.query(sql<{ id: string; host_member_id: string }>`
          SELECT id, host_member_id FROM spaces WHERE host_member_id IN (${join(ids)})
          AND (stopped_at IS NULL AND ended_at IS NULL) AND deleted_at IS NULL`);
  return people.map((owners): Topic[] => [
    ...owners.map((id): Topic => `user:${id}`),
    ...spaces
      .filter((space) => owners.includes(space.host_member_id))
      .map((space): Topic => `room:${space.id}`),
  ]);
}

function peerIdsOfMatch(row: ActiveMatchPeersRow): readonly string[] {
  return [row.white_id, row.black_id, row.red_id, row.blue_id].filter(
    (id): id is string =>
      typeof id === 'string' && id.length > 0 && id !== row.owner_id
  );
}

export async function profileMatchPeerTopicsByRow(
  rows: readonly QueryRow[],
  ctx: TopicMapCtx,
  db?: MutationDb
): Promise<readonly (readonly Topic[])[]> {
  if (db === undefined || rows.length === 0) return rows.map(() => []);
  const rowIds = rows.map((row) => {
    const value = row['id'];
    return typeof value === 'string' && value.length > 0 ? value : ctx.actorId;
  });
  const ids = [...new Set(rowIds.filter((id) => id.length > 0))];
  if (ids.length === 0) return rows.map(() => []);
  const matches = await db.query(sql<ActiveMatchPeersRow>`
    SELECT p.owner_id, g.white_id, g.black_id, g.red_id, g.blue_id
    FROM chess_multiplayer_players AS p
    INNER JOIN chess_multiplayer_games AS g ON g.id = p.game_id
    WHERE p.deleted_at IS NULL
      AND g.deleted_at IS NULL
      AND p.owner_id IN (${join(ids)})
  `);
  const byUser = new Map<string, Set<Topic>>();
  for (const match of matches) {
    let topics = byUser.get(match.owner_id);
    if (topics === undefined) {
      topics = new Set();
      byUser.set(match.owner_id, topics);
    }
    for (const peerId of peerIdsOfMatch(match)) topics.add(`user:${peerId}`);
  }
  return rowIds.map((id) => [...(byUser.get(id) ?? [])]);
}
