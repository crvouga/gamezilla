import { expect, test } from 'bun:test';
import { friendships } from '@libs/friends-shared-ts/friendships-query';
import { FRIENDS_TABLES } from '@libs/friends-shared-ts/tables';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { queryCtxOver } from './query-context.fixture';

test('friend profiles carry the same username uniqueness value as own profiles', async () => {
  const db = await openConformanceDb([...FRIENDS_TABLES, ...PROFILE_TABLES]);
  const stamp = '2026-10-01T00:00:00.000Z';
  try {
    await db.run(sql`
      INSERT INTO profile (id, username, username_norm, created_at)
      VALUES (${'bob'}, ${'bob_new'}, ${'bob_new'}, ${stamp})
    `);
    await db.run(sql`
      INSERT INTO friends_friendships (id, user_low, user_high, created_at)
      VALUES (${'alice-bob'}, ${'alice'}, ${'bob'}, ${stamp})
    `);
    const snapshot = await friendships.run(
      queryCtxOver(db, {
        actorId: 'alice',
        accountId: 'alice',
        deviceId: 'phone',
        isAnon: false,
        now: () => new Date(stamp),
      }),
      {}
    );
    expect(snapshot['profile']).toEqual([
      expect.objectContaining({
        id: 'bob',
        username: 'bob_new',
        username_norm: 'bob_new',
      }),
    ]);
  } finally {
    await db.disconnect();
  }
});
