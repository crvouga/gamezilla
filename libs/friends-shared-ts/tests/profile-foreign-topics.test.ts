import { expect, test } from 'bun:test';
import { FRIENDS_TABLES } from '@libs/friends-shared-ts/tables';
import { FRIENDS_FOREIGN_TOPICS } from '@libs/friends-shared-ts/topic-map';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { TopicMapCtx } from '@pkgs/sync-engine-shared-ts/topic-map';

const CTX: TopicMapCtx = {
  actorId: 'bob',
  accountId: 'bob',
  deviceId: 'phone',
  isAnon: false,
};

test('profile updates fan out to active friends and skip removed friendships', async () => {
  const db = await openConformanceDb(FRIENDS_TABLES);
  const stamp = '2026-10-01T00:00:00.000Z';
  try {
    await db.run(sql`
      INSERT INTO friends_friendships (id, user_low, user_high, created_at, deleted_at)
      VALUES
        (${'f1'}, ${'alice'}, ${'bob'}, ${stamp}, ${null}),
        (${'f2'}, ${'bob'}, ${'carol'}, ${stamp}, ${null}),
        (${'f3'}, ${'bob'}, ${'dave'}, ${stamp}, ${stamp})
    `);
    const topics = await FRIENDS_FOREIGN_TOPICS.profile.topics(
      { id: 'bob', username: 'robert_1' },
      CTX,
      db
    );
    expect([...topics].sort()).toEqual(['user:alice', 'user:carol']);

    const batch = await FRIENDS_FOREIGN_TOPICS.profile.topicsByRow(
      [{ id: 'bob' }, { id: 'alice' }, { id: 'dave' }],
      CTX,
      db
    );
    expect(batch.map((list) => [...list].sort())).toEqual([
      ['user:alice', 'user:carol'],
      ['user:bob'],
      [],
    ]);
  } finally {
    await db.disconnect();
  }
});
