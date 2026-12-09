import { expect, test } from 'bun:test';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { prepareMutationPush } from '@pkgs/sync-engine-server-ts/prepare-mutation-push';
import { recordMutationRejection } from '@pkgs/sync-engine-server-ts/replay-mutation';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import type { TopicMap } from '@pkgs/sync-engine-shared-ts/topic-map';

const AUTH = {
  actorId: 'alice',
  deviceId: 'dev-1',
  accountId: 'alice',
  isAnon: false,
} as const;

async function yieldMicrotasks(steps: number): Promise<void> {
  for (let i = 0; i < steps; i += 1) {
    await Promise.resolve();
  }
}

function wrapWaveTracker(inner: SqlClient) {
  const statements: string[] = [];
  let inFlight = 0;
  let waves = 0;
  const runTracked = async <T>(
    text: string,
    exec: () => Promise<T>
  ): Promise<T> => {
    statements.push(text.trim());
    if (inFlight === 0) waves += 1;
    inFlight += 1;
    try {
      await yieldMicrotasks(2);
      return await exec();
    } finally {
      inFlight -= 1;
    }
  };
  const wrapTx = (tx: SqlClient): SqlClient => ({
    connect: () => tx.connect(),
    disconnect: () => tx.disconnect(),
    prepare: (q) => tx.prepare(q),
    query: (q) => runTracked(q.sql, () => tx.query(q)),
    run: (q) => runTracked(q.sql, () => tx.run(q)),
    transaction: (fn, mode) => tx.transaction(fn, mode),
  });
  const db: SqlClient = {
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    prepare: (q) => inner.prepare(q),
    query: (q) => runTracked(q.sql, () => inner.query(q)),
    run: (q) => runTracked(q.sql, () => inner.run(q)),
    transaction: (fn, mode) => inner.transaction((tx) => fn(wrapTx(tx)), mode),
  };
  return {
    db,
    statements,
    waves: () => waves,
  };
}

function countingTopicMap() {
  let gameTopicCalls = 0;
  let playerTopicCalls = 0;
  const topicMap: TopicMap = {
    chess_multiplayer_games: {
      topics: () => [],
      async topicsByRow(rows, _ctx, db) {
        gameTopicCalls += 1;
        await db?.query(
          sql<{
            readonly id: string;
          }>`SELECT id FROM sync_engine_topic_seq LIMIT 1`
        );
        return rows.map((row) => [`user:${String(row['white_id'])}`]);
      },
    },
    chess_multiplayer_players: {
      topics: () => [],
      async topicsByRow(rows, _ctx, db) {
        playerTopicCalls += 1;
        await db?.query(
          sql<{
            readonly id: string;
          }>`SELECT id FROM sync_engine_topic_seq LIMIT 1`
        );
        return rows.map((row) => [`user:${String(row['owner_id'])}`]);
      },
    },
  };
  return {
    topicMap,
    gameTopicCalls: () => gameTopicCalls,
    playerTopicCalls: () => playerTopicCalls,
  };
}

test('prepareMutationPush resolves topicMap once per table and pipelines across tables', async () => {
  const rawDb = SqlClientImplMockingbirdSqlite.open();
  await rawDb.connect();
  try {
    await reconcileSqliteSchema(rawDb, syncEngineServerSchema);
    const tracked = wrapWaveTracker(rawDb);
    const topics = countingTopicMap();

    const push = await prepareMutationPush({
      db: tracked.db,
      auth: AUTH,
      captures: [
        {
          tables: ['chess_multiplayer_games', 'chess_multiplayer_players'],
          ids: {
            chess_multiplayer_games: ['game-1'],
            chess_multiplayer_players: ['player-1'],
          },
          images: {
            chess_multiplayer_games: [{ id: 'game-1', white_id: 'alice' }],
            chess_multiplayer_players: [{ id: 'player-1', owner_id: 'bob' }],
          },
        },
      ],
      topicMap: topics.topicMap,
      rowImageFanout: true,
      now: () => 1_000,
    });

    expect(topics.gameTopicCalls()).toBe(1);
    expect(topics.playerTopicCalls()).toBe(1);
    expect(tracked.waves()).toBe(2);
    expect([...push.pushSeqs.keys()].sort()).toEqual([
      'user:alice',
      'user:bob',
    ]);
    expect(push.rowsByTopic?.get('user:alice')).toEqual({
      chess_multiplayer_games: [{ id: 'game-1', white_id: 'alice' }],
    });
    expect(push.rowsByTopic?.get('user:bob')).toEqual({
      chess_multiplayer_players: [{ id: 'player-1', owner_id: 'bob' }],
    });
  } finally {
    await rawDb.disconnect();
  }
});

test('recordMutationRejection writes rejected status directly and pipelines side records', async () => {
  const rawDb = SqlClientImplMockingbirdSqlite.open();
  await rawDb.connect();
  try {
    await reconcileSqliteSchema(rawDb, syncEngineServerSchema);
    const tracked = wrapWaveTracker(rawDb);
    let nextId = 0;
    await recordMutationRejection(
      {
        serverDb: tracked.db,
        now: () => 1_000,
        createId: () => `id-${++nextId}`,
        auth: AUTH,
      },
      {
        id: 'mut-unavailable',
        name: 'playMultiplayerMove',
        args: '{}',
        clientId: 'dev-1',
        seq: 1,
        createdAt: new Date(1_000).toISOString(),
        originTraceparent: null,
      },
      {
        rule: 'playMultiplayerMove',
        code: 'CHESS_GAME_UNAVAILABLE',
        message: 'No multiplayer game is available to you.',
      }
    );

    expect(
      tracked.statements.some((s) =>
        s.startsWith('UPDATE sync_engine_mutations_applied')
      )
    ).toBe(false);
    expect(tracked.waves()).toBe(2);
    const applied = await rawDb.query(
      sql<{
        readonly mutation_id: string;
        readonly status: string;
      }>`SELECT mutation_id, status FROM sync_engine_mutations_applied`
    );
    expect(applied).toEqual([
      { mutation_id: 'mut-unavailable', status: 'rejected' },
    ]);
  } finally {
    await rawDb.disconnect();
  }
});
