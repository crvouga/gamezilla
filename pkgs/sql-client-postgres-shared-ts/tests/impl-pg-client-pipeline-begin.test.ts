import { expect, test } from 'bun:test';
import { SqlClientImplPgClient } from '@pkgs/sql-client-postgres-shared-ts/impl-pg-client';
import type {
  Client,
  QueryResult,
  QueryResultRow,
} from '@pkgs/sql-client-postgres-shared-ts/pg-types';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import sql from '@pkgs/sql-root-shared-ts/sql';

async function yieldMicrotasks(steps: number): Promise<void> {
  for (let i = 0; i < steps; i += 1) {
    await Promise.resolve();
  }
}

function createWaveTrackingPgClient(options: {
  readonly pipeline: boolean;
  readonly failOn?: string;
}) {
  let inFlight = 0;
  let waves = 0;
  const executed: string[] = [];
  const client: Client = {
    pipeline: options.pipeline,
    connect: async () => undefined,
    end: async () => undefined,
    query: async <T extends QueryResultRow = QueryResultRow>(
      text: string
    ): Promise<QueryResult<T>> => {
      if (inFlight === 0) waves += 1;
      inFlight += 1;
      executed.push(text.trim());
      await yieldMicrotasks(2);
      inFlight -= 1;
      if (options.failOn !== undefined && text.includes(options.failOn)) {
        throw new Error(`boom:${options.failOn}`);
      }
      const rows: T[] = [];
      return { rows, rowCount: 0, fields: [] };
    },
  };
  return {
    client,
    executed,
    waves: () => waves,
  };
}

test('SqlClientImplPgClient pipelines BEGIN with the first transaction query when pipeline is enabled', async () => {
  const tracker = createWaveTrackingPgClient({ pipeline: true });
  const db = new SqlClientImplPgClient(
    tracker.client,
    createPostgresDbScope('public'),
    false
  );

  await db.transaction(async (tx) => {
    await tx.query(sql<{ n: number }>`SELECT 1 AS n`);
  });

  expect(tracker.executed).toEqual([
    'BEGIN ISOLATION LEVEL SERIALIZABLE',
    'SELECT 1 AS n',
    'COMMIT',
  ]);
  expect(tracker.waves()).toBe(2);
});

test('SqlClientImplPgClient rolls back cleanly when a pipelined transaction body throws', async () => {
  const tracker = createWaveTrackingPgClient({
    pipeline: true,
    failOn: 'SELECT fail',
  });
  const db = new SqlClientImplPgClient(
    tracker.client,
    createPostgresDbScope('public'),
    false
  );

  await expect(
    db.transaction(async (tx) => {
      await tx.query(sql<{ n: number }>`SELECT fail`);
    })
  ).rejects.toThrow('boom:SELECT fail');

  expect(tracker.executed).toEqual([
    'BEGIN ISOLATION LEVEL SERIALIZABLE',
    'SELECT fail',
    'ROLLBACK',
  ]);
});

test('SqlClientImplPgClient skips ROLLBACK when pipelined BEGIN itself fails', async () => {
  const tracker = createWaveTrackingPgClient({
    pipeline: true,
    failOn: 'BEGIN',
  });
  const db = new SqlClientImplPgClient(
    tracker.client,
    createPostgresDbScope('public'),
    false
  );

  await expect(
    db.transaction(async (tx) => {
      await tx.query(sql<{ n: number }>`SELECT 1`);
    })
  ).rejects.toThrow('boom:BEGIN');

  expect(tracker.executed).not.toContain('ROLLBACK');
});
