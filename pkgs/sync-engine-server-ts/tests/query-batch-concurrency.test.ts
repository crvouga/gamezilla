import { expect, test } from 'bun:test';
import type {
  RunResult,
  SqlClient,
  SqlTransactionMode,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { resultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { createSyncApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import { queryRegistry } from '@pkgs/sync-engine-shared-ts/queries-registry';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';
import { insertGame, openGamesDb } from './result-query-fixture';

async function yieldTurn(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function wrapTxQueries(tx: SqlClient): SqlClient {
  return {
    ...tx,
    async query<R extends Record<string, unknown>>(q: Sql<R>): Promise<R[]> {
      await yieldTurn();
      return tx.query(q);
    },
  };
}

function createConcurrencyTrackingDb(inner: SqlClient) {
  let inFlightQueries = 0;
  let maxConcurrentQueries = 0;
  let activeTransactions = 0;
  let txOverlapCount = 0;
  let topicSeqQueries = 0;

  const tracked: SqlClient = {
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    async query<T extends Record<string, unknown>>(q: Sql<T>): Promise<T[]> {
      if (activeTransactions > 0) txOverlapCount += 1;
      if (q.sql.includes('sync_engine_topic_seq')) topicSeqQueries += 1;
      inFlightQueries += 1;
      if (inFlightQueries > maxConcurrentQueries) {
        maxConcurrentQueries = inFlightQueries;
      }
      try {
        await yieldTurn();
        return await inner.query(q);
      } finally {
        inFlightQueries -= 1;
      }
    },
    run: (q: Sql<unknown>): Promise<RunResult> => inner.run(q),
    prepare: (q) => inner.prepare(q),
    async transaction<T>(
      fn: (tx: SqlClient) => Promise<T>,
      mode?: SqlTransactionMode
    ): Promise<T> {
      if (inFlightQueries > 0 || activeTransactions > 0) txOverlapCount += 1;
      activeTransactions += 1;
      try {
        return await inner.transaction((tx) => fn(wrapTxQueries(tx)), mode);
      } finally {
        activeTransactions -= 1;
      }
    },
  };

  return {
    db: tracked,
    stats: () => ({ maxConcurrentQueries, txOverlapCount, topicSeqQueries }),
  };
}

const entityA = defineQuery({
  name: 'entityA',
  sharedCacheTopic: 'topic:shared',
  async run({ db }) {
    const games = await db.query(sql`SELECT * FROM games`);
    return { games };
  },
});

const entityB = defineQuery({
  name: 'entityB',
  sharedCacheTopic: 'topic:shared',
  async run({ db }) {
    const games = await db.query(sql`SELECT * FROM games`);
    return { games };
  },
});

const singleCount = defineQuery({
  name: 'singleCount',
  result: z.number(),
});

const multiSnapshot = defineQuery({
  name: 'multiSnapshot',
  result: z.object({ a: z.number(), b: z.number() }),
});

function createBatchTestApp(db: SqlClient) {
  return createSyncApp({
    resolveAuth: async () => ({
      actorId: 'alice',
      deviceId: 'dev-1',
      accountId: 'alice',
      isAnon: false,
    }),
    getSql: () => db,
    queries: queryRegistry([entityA, entityB, singleCount, multiSnapshot]),
    queryRunners: resultRunnerRegistry([
      implementQuery(singleCount, {
        singleStatement: true,
        async run({ db: reader }) {
          const [row] = await reader.query(
            sql<{
              n: number;
            }>`SELECT COUNT(*) AS n FROM games WHERE deleted_at IS NULL`
          );
          return Number(row?.['n'] ?? 0);
        },
      }),
      implementQuery(multiSnapshot, {
        async run({ db: reader }) {
          const [r1, r2] = await Promise.all([
            reader.query(
              sql<{
                n: number;
              }>`SELECT COUNT(*) AS n FROM games WHERE deleted_at IS NULL`
            ),
            reader.query(
              sql<{
                n: number;
              }>`SELECT COUNT(*) AS n FROM games WHERE deleted_at IS NULL`
            ),
          ]);
          return {
            a: Number(r1[0]?.['n'] ?? 0),
            b: Number(r2[0]?.['n'] ?? 0),
          };
        },
      }),
    ]),
    mutations: mutationRegistry([]),
    pubsub: {
      publish: async () => undefined,
      subscribe: () => () => undefined,
      status: () => 'connected',
      onStatus: () => () => undefined,
      close: () => undefined,
    },
    now: () => 1_700_000_000_000,
    createId: () => 'id',
    nextCheckpoint: () => '1',
  });
}

test('query batch pipelines non-transactional reads concurrently without overlapping snapshot transactions', async () => {
  const inner = await openGamesDb();
  try {
    await inner.run(
      sql`CREATE TABLE IF NOT EXISTS sync_engine_topic_seq (id TEXT PRIMARY KEY, n INTEGER NOT NULL, deleted_at TEXT)`
    );
    await inner.run(
      sql`INSERT INTO sync_engine_topic_seq (id, n, deleted_at) VALUES ('topic:shared', 1, NULL)`
    );
    await insertGame(inner, 'g1', 'alice');
    const tracked = createConcurrencyTrackingDb(inner);
    const app = createBatchTestApp(tracked.db);

    const res = await app.request('http://test/query', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
      },
      body: JSON.stringify({
        queries: [
          { name: 'entityA', params: {} },
          { name: 'multiSnapshot', params: {} },
          { name: 'entityB', params: {} },
          { name: 'singleCount', params: {} },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const body = z
      .object({
        responses: z.array(z.object({ status: z.string() })),
      })
      .parse(await res.json());
    expect(body.responses.map((r) => r.status)).toEqual([
      'ok',
      'ok',
      'ok',
      'ok',
    ]);

    const { maxConcurrentQueries, txOverlapCount, topicSeqQueries } =
      tracked.stats();
    expect(maxConcurrentQueries).toBeGreaterThanOrEqual(2);
    expect(txOverlapCount).toBe(0);
    expect(topicSeqQueries).toBe(1);
  } finally {
    await inner.disconnect();
  }
});
