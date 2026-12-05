import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';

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
          AND ended_at IS NULL AND deleted_at IS NULL`);
  return people.map((owners): Topic[] => [
    ...owners.map((id): Topic => `user:${id}`),
    ...spaces
      .filter((space) => owners.includes(space.host_member_id))
      .map((space): Topic => `room:${space.id}`),
  ]);
}
