import { expect, test } from 'bun:test';
import { sqlite } from '@pkgs/db-schema-sqlite-shared-ts/driver';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  allocateTopicPushSeq,
  allocateTopicPushSeqs,
} from '@pkgs/sync-engine-server-ts/allocate-topic-push-seq';
import {
  createSharedQueryCache,
  runQuery,
} from '@pkgs/sync-engine-server-ts/run-query';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import { z } from 'zod';

const TOPIC = 'system:test-content' as const;

function wrapRecordingDb(inner: SqlClient) {
  const recordedSql: string[] = [];
  const db: SqlClient = {
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    query: (stmt) => {
      recordedSql.push(stmt.sql);
      return inner.query(stmt);
    },
    run: (stmt) => inner.run(stmt),
    prepare: (stmt) => inner.prepare(stmt),
    transaction: (fn) => inner.transaction(fn),
  };
  return { db, recordedSql };
}

async function openSeededFixture() {
  const inner = SqlClientImplMockingbirdSqlite.open();
  const { db, recordedSql } = wrapRecordingDb(inner);
  await sqlite(syncEngineServerSchema, inner).reconcile();
  let now = 1_000;
  let executions = 0;
  let status = 'published';
  let cp = 0;
  await allocateTopicPushSeq(db, TOPIC, () => now);
  const contentQuery = defineQuery({
    name: 'publicContent',
    params: z.object({ id: z.string() }).strict(),
    sampleParams: { id: 'doc-1' },
    entryChannel: () => [TOPIC],
    sharedCacheTopic: TOPIC,
    async run(_ctx, { id }) {
      executions += 1;
      return {
        items: [{ id, status, updated_at: String(now), deleted_at: null }],
      };
    },
  });
  const cache = createSharedQueryCache();
  const invoke = (actorId: string, lastHash?: string) =>
    runQuery(
      {
        db,
        registry: { publicContent: contentQuery },
        auth: {
          actorId,
          deviceId: `dev-${actorId}`,
          accountId: actorId,
          isAnon: false,
          now: () => new Date(now),
        },
        nextCheckpoint: () => `cp-${String(++cp)}`,
        sharedQueryCache: cache,
      },
      { name: 'publicContent', params: { id: 'doc-1' }, lastHash }
    );
  return {
    db,
    invoke,
    getExecutions: () => executions,
    recordedSql,
    clearRecordedSql: () => {
      recordedSql.length = 0;
    },
    withdraw: async () => {
      status = 'withdrawn';
      now += 1_000;
      await allocateTopicPushSeq(db, TOPIC, () => now);
    },
  };
}

test('shared query cache reuses response and hash until topic seq advances', async () => {
  const f = await openSeededFixture();
  try {
    const first = await f.invoke('alice');
    expect(first.status).toBe('ok');
    expect(f.getExecutions()).toBe(1);
    if (first.status !== 'ok') throw new Error('expected ok');

    const second = await f.invoke('bob');
    expect(f.getExecutions()).toBe(1);
    if (second.status !== 'ok') throw new Error('expected ok');
    expect(second.hash).toBe(first.hash);

    expect(await f.invoke('carol', first.hash)).toEqual({
      status: 'not_modified',
    });
    expect(f.getExecutions()).toBe(1);

    f.clearRecordedSql();
    const warm = await f.invoke('dave');
    expect(warm.status).toBe('ok');
    expect(f.recordedSql).toHaveLength(1);
    expect(f.recordedSql[0]).toContain('sync_engine_topic_seq');

    await f.withdraw();
    const afterWithdraw = await f.invoke('carol', first.hash);
    expect(f.getExecutions()).toBe(2);
    if (afterWithdraw.status !== 'ok' || !('tables' in afterWithdraw)) {
      throw new Error('expected entity snapshot');
    }
    expect(afterWithdraw.tables['items']?.[0]?.['status']).toBe('withdrawn');
    expect(afterWithdraw.hash).not.toBe(first.hash);
  } finally {
    await f.db.disconnect();
  }
});

test('shared query cache bypasses safely when no sync_engine_topic_seq row exists', async () => {
  const inner = SqlClientImplMockingbirdSqlite.open();
  const recordedSql: string[] = [];
  const db: SqlClient = {
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    query: (stmt) => {
      recordedSql.push(stmt.sql);
      return inner.query(stmt);
    },
    run: (stmt) => inner.run(stmt),
    prepare: (stmt) => inner.prepare(stmt),
    transaction: (fn) => inner.transaction(fn),
  };
  await sqlite(syncEngineServerSchema, inner).reconcile();
  let calls = 0;
  const query = defineQuery({
    name: 'unseededContent',
    sharedCacheTopic: TOPIC,
    async run() {
      calls += 1;
      return { items: [{ id: String(calls), deleted_at: null }] };
    },
  });
  const cache = createSharedQueryCache();
  const runOnce = () =>
    runQuery(
      {
        db,
        registry: { unseededContent: query },
        auth: {
          actorId: 'alice',
          deviceId: 'dev-a',
          accountId: 'alice',
          isAnon: false,
          now: () => new Date(0),
        },
        nextCheckpoint: () => 'cp-1',
        sharedQueryCache: cache,
      },
      { name: 'unseededContent', params: {} }
    );
  await runOnce();
  await runOnce();
  expect(calls).toBe(2);
  const rows = await db.query(
    sql<{ readonly id: string }>`SELECT id FROM sync_engine_topic_seq`
  );
  expect(rows).toHaveLength(0);
  await db.disconnect();
});

test('multi-topic allocations lock the same rows in the same order regardless of caller order', async () => {
  const fixture = await openSeededFixture();
  const sqlParameters: unknown[][] = [];
  const db: SqlClient = {
    ...fixture.db,
    query: (statement) => {
      sqlParameters.push([...statement.values]);
      return fixture.db.query(statement);
    },
  };
  try {
    const first = await allocateTopicPushSeqs(
      db,
      ['user:b', 'user:a'],
      () => 1000
    );
    const second = await allocateTopicPushSeqs(
      db,
      ['user:a', 'user:b'],
      () => 1000
    );
    expect(sqlParameters[0]).toEqual(sqlParameters[1]);
    expect(first.get('user:a')).toBe('1');
    expect(second.get('user:a')).toBe('2');
  } finally {
    await db.disconnect();
  }
});
