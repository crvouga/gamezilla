import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { operationOutcomeQuery } from '@pkgs/sync-engine-results-shared-ts/operation-query';
import { resultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { createSyncApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { createExternalReads } from '@pkgs/sync-engine-server-ts/external-reads';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import { withFrameworkRunners } from '@pkgs/sync-engine-server-ts/operation-query-runner';
import {
  createSharedQueryCache,
  runQuery,
} from '@pkgs/sync-engine-server-ts/run-query';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import { queryRegistry } from '@pkgs/sync-engine-shared-ts/queries-registry';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';
import { openGamesDb } from './result-query-fixture';

async function yieldMicrotasks(steps: number): Promise<void> {
  for (let i = 0; i < steps; i += 1) {
    await Promise.resolve();
  }
}

function wrapWaveCounter(inner: SqlClient): {
  readonly db: Pick<SqlClient, 'query'>;
  readonly getWaves: () => number;
  readonly resetWaves: () => void;
} {
  let inFlight = 0;
  let waves = 0;
  return {
    db: {
      query: async (q) => {
        if (inFlight === 0) waves += 1;
        inFlight += 1;
        await yieldMicrotasks(2);
        const rows = await inner.query(q);
        inFlight -= 1;
        return rows;
      },
    },
    getWaves: () => waves,
    resetWaves: () => {
      waves = 0;
    },
  };
}

test('runQuery pipelines authorize and sharedCacheTopic topic-seq check in a single wave on cache hit', async () => {
  const TOPIC = 'topic:shared-fast';
  const sharedDef = defineQuery({
    name: 'sharedFast',
    sharedCacheTopic: TOPIC,
    authorize: async (ctx) => {
      await ctx.db.query(sql`SELECT id FROM games`);
      return true;
    },
    async run(ctx) {
      return {
        games: await ctx.db.query(sql`SELECT id FROM games`),
      };
    },
  });

  const rawDb = await openGamesDb();
  try {
    await rawDb.run(sql`
      CREATE TABLE IF NOT EXISTS sync_engine_topic_seq (
        id TEXT PRIMARY KEY,
        n INTEGER NOT NULL,
        deleted_at TEXT
      )
    `);
    await rawDb.run(sql`
      INSERT INTO sync_engine_topic_seq (id, n) VALUES (${TOPIC}, ${7})
    `);
    const tracker = wrapWaveCounter(rawDb);
    const deps = {
      db: tracker.db,
      registry: queryRegistry([sharedDef]),
      auth: {
        actorId: 'alice',
        deviceId: 'dev-1',
        accountId: 'alice',
        isAnon: false,
        now: () => new Date('2026-12-09T00:00:00.000Z'),
      },
      nextCheckpoint: () => '1',
      sharedQueryCache: createSharedQueryCache(),
    };

    await runQuery(deps, { name: 'sharedFast', params: {} });

    tracker.resetWaves();
    const res = await runQuery(deps, { name: 'sharedFast', params: {} });
    expect(res.status).toBe('ok');
    expect(tracker.getWaves()).toBe(1);
  } finally {
    await rawDb.disconnect();
  }
});

test('operationOutcome runner declares singleStatement to avoid snapshot transaction round-trips', () => {
  const runners = withFrameworkRunners({});
  const runner = runners[operationOutcomeQuery.name];
  expect(runner).toBeDefined();
  expect(
    runner !== undefined &&
      'singleStatement' in runner &&
      runner.singleStatement
  ).toBe(true);
});

const entitySlow = defineQuery({
  name: 'entitySlow',
  async run(ctx) {
    return {
      games: await ctx.db.query(sql`SELECT id FROM games`),
    };
  },
});

const composedPeer = defineQuery({
  name: 'composedPeer',
  result: z.number(),
  sources: ['external:peer'],
});

function buildConcurrentBatchApp(
  db: SqlClient,
  track: (run: () => Promise<void>) => Promise<void>
) {
  const time = createHarnessClock({ startMs: Date.UTC(2026, 0, 1) });
  return createSyncApp({
    resolveAuth: async () => ({
      actorId: 'alice',
      deviceId: 'dev-1',
      accountId: 'alice',
      isAnon: false,
    }),
    getSql: () => db,
    queries: queryRegistry([entitySlow, composedPeer]),
    queryRunners: resultRunnerRegistry([
      implementQuery(composedPeer, {
        async compose({ external }) {
          await track(() => yieldMicrotasks(4));
          const read = await external.read(
            {
              key: 'peer',
              result: z.number(),
              maxAgeMs: 1_000,
              timeoutMs: 500,
            },
            async () => 42
          );
          return read.value;
        },
      }),
    ]),
    composed: {
      external: createExternalReads({
        now: time.clock.now,
        timers: time.timers,
      }),
      timers: time.timers,
      timeoutMs: 800,
    },
    mutations: mutationRegistry([]),
    now: time.clock.now,
    createId: () => 'id',
    nextCheckpoint: () => '1',
  });
}

test('runBatch starts composed queries concurrently with parallel queries', async () => {
  let inFlight = 0;
  let maxConcurrency = 0;
  const track = async (work: () => Promise<void>): Promise<void> => {
    inFlight += 1;
    if (inFlight > maxConcurrency) maxConcurrency = inFlight;
    await work();
    inFlight -= 1;
  };
  const db: SqlClient = {
    connect: async () => undefined,
    disconnect: async () => undefined,
    query: async () => {
      await track(() => yieldMicrotasks(4));
      return [];
    },
    run: async () => ({ changes: 0, lastInsertRowid: 0 }),
    prepare: () => {
      throw new Error('unused');
    },
    transaction: async (fn) => fn(db),
  };

  const app = buildConcurrentBatchApp(db, track);
  const res = await app.request('http://test/query', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
    },
    body: JSON.stringify({
      queries: [
        { name: 'entitySlow', params: {} },
        { name: 'composedPeer', params: {} },
      ],
    }),
  });
  expect(res.status).toBe(200);
  expect(maxConcurrency).toBe(2);
});
