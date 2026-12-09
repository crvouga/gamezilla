import { expect, test } from 'bun:test';
import { sqlite } from '@pkgs/db-schema-sqlite-shared-ts/driver';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { resultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { allocateTopicPushSeq } from '@pkgs/sync-engine-server-ts/allocate-topic-push-seq';
import { createSyncApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import { queryRegistry } from '@pkgs/sync-engine-shared-ts/queries-registry';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';
import { insertGame, openGamesDb } from './result-query-fixture';

const SHARED_TOPIC = 'system:batch-shared' as const;

const responseBodySchema = z.object({
  responses: z.array(
    z.object({
      status: z.string(),
      result: z.object({ value: z.number() }).optional(),
    })
  ),
});

const alphaEntity = defineQuery({
  name: 'alphaEntity',
  async run({ db }) {
    const games = await db.query(sql`SELECT * FROM games`);
    return { games };
  },
});

const betaEntity = defineQuery({
  name: 'betaEntity',
  async run({ db }) {
    const games = await db.query(sql`SELECT * FROM games`);
    return { games };
  },
});

const singleCount = defineQuery({
  name: 'singleCount',
  result: z.number(),
  retention: 'essential',
});

const multiSnapshot = defineQuery({
  name: 'multiSnapshot',
  result: z.number(),
  retention: 'essential',
});

const sharedOne = defineQuery({
  name: 'sharedOne',
  sharedCacheTopic: SHARED_TOPIC,
  async run() {
    return { games: [] };
  },
});

const sharedTwo = defineQuery({
  name: 'sharedTwo',
  sharedCacheTopic: SHARED_TOPIC,
  async run() {
    return { games: [] };
  },
});

async function yieldMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function withConcurrencyTracker(inner: SqlClient) {
  let active = 0;
  let maxConcurrent = 0;
  let inTransaction = false;
  let overlappedTransaction = false;
  let topicSeqQueries = 0;
  const trackQuery = async <T extends Record<string, unknown>>(
    run: () => Promise<T[]>,
    statement: string,
    insideTx: boolean
  ): Promise<T[]> => {
    if (statement.includes('sync_engine_topic_seq')) topicSeqQueries += 1;
    if (inTransaction && !insideTx) overlappedTransaction = true;
    active += 1;
    if (active > maxConcurrent) maxConcurrent = active;
    try {
      await yieldMicrotasks();
      return await run();
    } finally {
      active -= 1;
    }
  };
  const db: SqlClient = {
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    query: (stmt) => trackQuery(() => inner.query(stmt), stmt.sql, false),
    run: (stmt) => inner.run(stmt),
    prepare: (stmt) => inner.prepare(stmt),
    transaction: async (fn, mode) => {
      if (active > 0 || inTransaction) overlappedTransaction = true;
      inTransaction = true;
      try {
        return await inner.transaction(
          (tx) =>
            fn({
              ...tx,
              query: (stmt) => trackQuery(() => tx.query(stmt), stmt.sql, true),
            }),
          mode
        );
      } finally {
        inTransaction = false;
      }
    },
  };
  return {
    db,
    getMaxConcurrent: () => maxConcurrent,
    didOverlapTransaction: () => overlappedTransaction,
    getTopicSeqQueries: () => topicSeqQueries,
  };
}

function queryRequest(queries: readonly { name: string; params: object }[]) {
  return new Request('http://test/query', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
    },
    body: JSON.stringify({ queries }),
  });
}

function createBatchApp(db: SqlClient) {
  let cp = 0;
  return createSyncApp({
    resolveAuth: async () => ({
      actorId: 'alice',
      deviceId: 'dev',
      accountId: 'alice',
      isAnon: false,
    }),
    getSql: () => db,
    queries: queryRegistry([
      alphaEntity,
      betaEntity,
      singleCount,
      multiSnapshot,
    ]),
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
          const [a, b] = await Promise.all([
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
          return Number(a[0]?.['n'] ?? 0) + Number(b[0]?.['n'] ?? 0);
        },
      }),
    ]),
    mutations: mutationRegistry([]),
    now: () => 1_000,
    createId: () => 'id',
    nextCheckpoint: () => `cp-${String(++cp)}`,
  });
}

test('batch runs entity and single-statement result queries concurrently without overlapping snapshot transactions', async () => {
  const inner = await openGamesDb();
  await insertGame(inner, 'g1', 'alice');
  const tracked = withConcurrencyTracker(inner);
  const app = createBatchApp(tracked.db);
  try {
    const res = await app.request(
      queryRequest([
        { name: 'alphaEntity', params: {} },
        { name: 'multiSnapshot', params: {} },
        { name: 'betaEntity', params: {} },
        { name: 'singleCount', params: {} },
      ])
    );
    expect(res.status).toBe(200);
    const body = responseBodySchema.parse(await res.json());
    expect(body.responses).toHaveLength(4);
    expect(body.responses.map((r) => r.status)).toEqual([
      'ok',
      'ok',
      'ok',
      'ok',
    ]);
    expect(body.responses[1]?.result?.value).toBe(2);
    expect(body.responses[3]?.result?.value).toBe(1);
    expect(tracked.getMaxConcurrent()).toBeGreaterThanOrEqual(3);
    expect(tracked.didOverlapTransaction()).toBe(false);
  } finally {
    await inner.disconnect();
  }
});

test('concurrent shared-cache queries in one batch coalesce topic sequence lookups', async () => {
  const inner = SqlClientImplMockingbirdSqlite.open();
  await sqlite(syncEngineServerSchema, inner).reconcile();
  await allocateTopicPushSeq(inner, SHARED_TOPIC, () => 1_000);
  const tracked = withConcurrencyTracker(inner);
  let cp = 0;
  const stubPubSub: PubSub = {
    publish: async () => undefined,
    subscribe: () => () => undefined,
    status: () => 'connected',
    onStatus: () => () => undefined,
    close: () => undefined,
  };
  const app = createSyncApp({
    resolveAuth: async () => ({
      actorId: 'alice',
      deviceId: 'dev',
      accountId: 'alice',
      isAnon: false,
    }),
    getSql: () => tracked.db,
    queries: queryRegistry([sharedOne, sharedTwo]),
    mutations: mutationRegistry([]),
    pubsub: stubPubSub,
    now: () => 1_000,
    createId: () => 'id',
    nextCheckpoint: () => `cp-${String(++cp)}`,
  });
  try {
    const res = await app.request(
      queryRequest([
        { name: 'sharedOne', params: {} },
        { name: 'sharedTwo', params: {} },
      ])
    );
    expect(res.status).toBe(200);
    expect(tracked.getTopicSeqQueries()).toBe(1);
  } finally {
    await inner.disconnect();
  }
});
