import { expect, test } from 'bun:test';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql, { unsafe } from '@pkgs/sql-root-shared-ts/sql';
import { prepareMutationPush } from '@pkgs/sync-engine-server-ts/prepare-mutation-push';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import type {
  TopicMap,
  TopicMapCtx,
} from '@pkgs/sync-engine-shared-ts/topic-map';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';

const AUTH: TopicMapCtx = {
  actorId: 'alice',
  deviceId: 'dev-1',
  accountId: 'alice',
  isAnon: false,
};

const TOPIC_MAP: TopicMap = {
  games: {
    topics: (row) => [
      `user:${String(row['white_id'])}`,
      `user:${String(row['black_id'])}`,
    ],
  },
  searches: {
    topics: (row) => [`user:${String(row['owner_id'])}`],
  },
};

const ENV = {
  ...AUTH,
  now: () => new Date('2026-12-08T00:00:00.000Z'),
  createId: () => 'id-1',
};

async function openFixtureDb() {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await reconcileSqliteSchema(db, syncEngineServerSchema);
  await db.run(
    unsafe(`
      CREATE TABLE games (
        id TEXT PRIMARY KEY,
        white_id TEXT NOT NULL,
        black_id TEXT NOT NULL,
        fen TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      )
    `)
  );
  await db.run(
    unsafe(`
      CREATE TABLE searches (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        standing TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      )
    `)
  );
  await db.run(
    unsafe(`
      CREATE TABLE internal_locks (
        id TEXT PRIMARY KEY,
        available INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      )
    `)
  );
  const iso = '2026-12-08T00:00:00.000Z';
  await db.run(sql`
    INSERT INTO internal_locks (id, available, created_at, updated_at, deleted_at)
    VALUES (${'alice'}, ${1}, ${iso}, ${iso}, ${null})
  `);
  await db.run(sql`
    INSERT INTO games (id, white_id, black_id, fen, created_at, updated_at, deleted_at)
    VALUES (${'g1'}, ${'alice'}, ${'bob'}, ${'start'}, ${iso}, ${iso}, ${null})
  `);
  return db;
}

test('internal non-topic-map writes without row images do not strip peer row fanout', async () => {
  const db = await openFixtureDb();
  try {
    const wrapped = wrapMutationDb(db, ENV);
    const iso = '2026-12-08T00:00:01.000Z';
    await wrapped.tx.query(sql<{ available: number }>`
      INSERT INTO internal_locks (id, available, created_at, updated_at, deleted_at)
      VALUES (${'alice'}, ${1}, ${iso}, ${iso}, ${null})
      ON CONFLICT (id) DO NOTHING
      RETURNING available
    `);
    await wrapped.tx.run(sql`
      UPDATE games SET fen = ${'e4'}, updated_at = ${iso} WHERE id = ${'g1'}
    `);
    const push = await prepareMutationPush({
      db,
      auth: AUTH,
      captures: [wrapped.getCapture()],
      topicMap: TOPIC_MAP,
      rowImageFanout: true,
      now: () => 1_700_000_000_000,
    });
    expect(push.rowsByTopic?.get('user:bob')?.['games']?.[0]?.['fen']).toBe(
      'e4'
    );
    expect(push.rowsByTopic?.get('user:alice')?.['games']?.[0]?.['fen']).toBe(
      'e4'
    );
  } finally {
    await db.disconnect();
  }
});

test('zero-row conditional updates on a topic-map table do not strip peer row fanout', async () => {
  const db = await openFixtureDb();
  try {
    const wrapped = wrapMutationDb(db, ENV);
    const iso = '2026-12-08T00:00:01.000Z';
    await wrapped.tx.run(sql`
      UPDATE searches SET standing = ${'ended'}, updated_at = ${iso}
      WHERE owner_id = ${'alice'} AND standing = ${'waiting'}
    `);
    await wrapped.tx.run(sql`
      UPDATE games SET fen = ${'d4'}, updated_at = ${iso} WHERE id = ${'g1'}
    `);
    const push = await prepareMutationPush({
      db,
      auth: AUTH,
      captures: [wrapped.getCapture()],
      topicMap: TOPIC_MAP,
      rowImageFanout: true,
      now: () => 1_700_000_000_000,
    });
    expect(push.rowsByTopic?.get('user:bob')?.['games']?.[0]?.['fen']).toBe(
      'd4'
    );
  } finally {
    await db.disconnect();
  }
});

test('a topic-map write with only partial RETURNING still falls back to refetch', async () => {
  const db = await openFixtureDb();
  try {
    const iso = '2026-12-08T00:00:00.000Z';
    await db.run(sql`
      INSERT INTO searches (id, owner_id, standing, created_at, updated_at, deleted_at)
      VALUES (${'s1'}, ${'alice'}, ${'waiting'}, ${iso}, ${iso}, ${null})
    `);
    const wrapped = wrapMutationDb(db, ENV);
    await wrapped.tx.query(sql<{ id: string }>`
      UPDATE searches SET standing = ${'ended'}, updated_at = ${iso}
      WHERE id = ${'s1'} RETURNING id
    `);
    await wrapped.tx.run(sql`
      UPDATE games SET fen = ${'c4'}, updated_at = ${iso} WHERE id = ${'g1'}
    `);
    const push = await prepareMutationPush({
      db,
      auth: AUTH,
      captures: [wrapped.getCapture()],
      topicMap: TOPIC_MAP,
      rowImageFanout: true,
      now: () => 1_700_000_000_000,
    });
    expect(push.rowsByTopic).toBeUndefined();
  } finally {
    await db.disconnect();
  }
});
