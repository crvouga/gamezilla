import { expect, test } from 'bun:test';
import { SPACES_FOREIGN_TOPICS } from '@libs/spaces-shared-ts/topic-map';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { TopicMapCtx } from '@pkgs/sync-engine-shared-ts/topic-map';

const ALICE_CTX: TopicMapCtx = {
  actorId: 'alice',
  deviceId: 'phone',
  accountId: 'alice',
  isAnon: false,
};

const BOB_CTX: TopicMapCtx = {
  actorId: 'bob',
  deviceId: 'phone',
  accountId: 'bob',
  isAnon: false,
};

test('profile updates fan out to open spaces where the user is host or member', async () => {
  const db = SqlClientImplBunSqlite.openMemory();
  try {
    await db.run(sql`CREATE TABLE spaces (
      id TEXT PRIMARY KEY,
      host_member_id TEXT,
      host_account_id TEXT,
      stopped_at TEXT,
      ended_at TEXT,
      deleted_at TEXT
    )`);
    await db.run(sql`CREATE TABLE spaces_users (
      id TEXT PRIMARY KEY,
      space_id TEXT,
      user_id TEXT,
      deleted_at TEXT
    )`);
    await db.run(sql`INSERT INTO spaces (id, host_member_id, host_account_id, ended_at, deleted_at) VALUES
      ('hosted', 'alice', 'alice', NULL, NULL),
      ('joined', 'carol', 'carol', NULL, NULL),
      ('stopped', 'alice', 'alice', '2026-10-01', NULL),
      ('deleted', 'alice', 'alice', NULL, '2026-10-01')`);
    await db.run(sql`INSERT INTO spaces_users VALUES
      ('m1', 'joined', 'alice', NULL),
      ('m2', 'hosted', 'bob', NULL),
      ('m3', 'stopped', 'bob', NULL),
      ('m4', 'joined', 'dave', '2026-10-01')`);

    const topics = await SPACES_FOREIGN_TOPICS.profile.topics(
      { id: 'alice', username: 'alice_w' },
      ALICE_CTX,
      db
    );
    expect([...topics].sort()).toEqual(['room:hosted', 'room:joined']);

    const batch = await SPACES_FOREIGN_TOPICS.profile.topicsByRow(
      [{ id: 'alice' }, { id: 'bob' }, { id: 'dave' }],
      ALICE_CTX,
      db
    );
    expect(batch.map((list) => [...list].sort())).toEqual([
      ['room:hosted', 'room:joined'],
      ['room:hosted'],
      [],
    ]);
  } finally {
    await db.disconnect();
  }
});

test('peer profile subscriptions bind to shared open space rooms only', () => {
  const held = {
    spaces: [
      {
        id: 'hosted',
        host_member_id: 'alice',
        host_account_id: 'alice',
        ended_at: null,
        deleted_at: null,
      },
      {
        id: 'stopped',
        host_member_id: 'alice',
        host_account_id: 'alice',
        ended_at: '2026-10-01',
        deleted_at: null,
      },
      {
        id: 'other',
        host_member_id: 'carol',
        host_account_id: 'carol',
        ended_at: null,
        deleted_at: null,
      },
    ],
    spaces_users: [
      { space_id: 'hosted', user_id: 'bob', deleted_at: null },
      { space_id: 'stopped', user_id: 'bob', deleted_at: null },
    ],
  };

  expect(
    SPACES_FOREIGN_TOPICS.profile.subscribeTopics(
      { id: 'alice' },
      BOB_CTX,
      held
    )
  ).toEqual(['room:hosted']);
  expect(
    SPACES_FOREIGN_TOPICS.profile.subscribeTopics({ id: 'bob' }, BOB_CTX, held)
  ).toEqual([]);
  expect(
    SPACES_FOREIGN_TOPICS.profile.subscribeTopics(
      { id: 'carol' },
      BOB_CTX,
      held
    )
  ).toEqual([]);
});
