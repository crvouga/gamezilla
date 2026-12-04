import { describe, expect, test } from 'bun:test';
import type {
  PgExecutor,
  PgRawSearchPathPinQueryArgs,
} from '@pkgs/sql-client-postgres-shared-ts/impl-pg-shared';
import {
  pgQueryWithOptionalSearchPathPin,
  pgRawQueryWithSearchPathPin,
  pgRunResultFromQuery,
  readLastInsertRowid,
} from '@pkgs/sql-client-postgres-shared-ts/impl-pg-shared';
import type { PoolClient } from '@pkgs/sql-client-postgres-shared-ts/pg-types';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';

const testScope = createPostgresDbScope('public');

type RecordedCall = { text: string; vals?: unknown[] };

function createRecordingClient(rows: Record<string, unknown>[] = []): {
  calls: RecordedCall[];
  client: PoolClient;
} {
  const calls: RecordedCall[] = [];
  const client: PoolClient = {
    query: async (text: string, vals?: unknown[]) => {
      calls.push(vals === undefined ? { text } : { text, vals });
      return { rows, rowCount: rows.length };
    },
    release: () => undefined,
  };
  return { calls, client };
}

function createPoolFixture(client: PoolClient): PgExecutor & {
  connect: () => Promise<PoolClient>;
  totalCount: number;
} {
  return {
    query: async () => {
      throw new Error('pool.query must not run when a client is checked out');
    },
    connect: async () => client,
    totalCount: 1,
  };
}

describe('readLastInsertRowid', () => {
  test('returns 0 when rows is undefined (multi-statement SET + DDL)', () => {
    expect(readLastInsertRowid(undefined)).toBe(0);
    expect(pgRunResultFromQuery({ rows: undefined, rowCount: null })).toEqual({
      changes: 0,
      lastInsertRowid: 0,
    });
  });
});

describe('pgQueryWithOptionalSearchPathPin pinned sessions', () => {
  test('checks out one pool client so SET and query share a session', async () => {
    const { calls, client } = createRecordingClient([{ ok: 1 }]);
    await pgQueryWithOptionalSearchPathPin({
      queryable: createPoolFixture(client),
      dbScope: testScope,
      pinSearchPathEachQuery: true,
      sql: 'SELECT 1 FROM kv LIMIT 1',
    });
    expect(calls).toHaveLength(4);
    expect(calls[0]?.text).toBe('BEGIN');
    expect(calls[1]?.text).toContain('SET LOCAL search_path TO');
    expect(calls[2]?.text).toContain('SELECT 1 FROM kv LIMIT 1');
    expect(calls[3]?.text).toBe('COMMIT');
  });

  test('wraps no-param queries in BEGIN/SET LOCAL/COMMIT on pooler connections', async () => {
    const { calls, client } = createRecordingClient([{ ok: 1 }]);
    await pgQueryWithOptionalSearchPathPin({
      queryable: client,
      dbScope: testScope,
      pinSearchPathEachQuery: true,
      sql: 'SELECT 1 FROM kv LIMIT 1',
    });
    expect(calls).toHaveLength(4);
    expect(calls[0]?.text).toBe('BEGIN');
    expect(calls[1]?.text).toContain('SET LOCAL search_path TO');
    expect(calls[2]?.text).toBe('SELECT 1 FROM kv LIMIT 1');
    expect(calls[3]?.text).toBe('COMMIT');
  });

  test('wraps parameterized queries in BEGIN/SET LOCAL/COMMIT on pooler connections', async () => {
    const { calls, client } = createRecordingClient();
    await pgQueryWithOptionalSearchPathPin({
      queryable: client,
      dbScope: testScope,
      pinSearchPathEachQuery: true,
      sql: 'SELECT 1 FROM kv WHERE key = ?',
      params: ['test-app'],
    });
    expect(calls).toHaveLength(4);
    expect(calls[0]?.text).toBe('BEGIN');
    expect(calls[1]?.text).toContain('SET LOCAL search_path TO');
    expect(calls[2]?.text).toBe('SELECT 1 FROM kv WHERE key = $1');
    expect(calls[2]?.vals).toEqual(['test-app']);
    expect(calls[3]?.text).toBe('COMMIT');
  });
});

describe('pgQueryWithOptionalSearchPathPin failures', () => {
  test('preserves query and rollback failures', async () => {
    const queryError = new Error('query failed');
    const rollbackError = new Error('rollback failed');
    const queryable: PgExecutor = {
      query: async (text: string) => {
        if (text === 'SELECT broken') throw queryError;
        if (text === 'ROLLBACK') throw rollbackError;
        return { rows: [], rowCount: 0 };
      },
    };

    try {
      await pgQueryWithOptionalSearchPathPin({
        queryable,
        dbScope: testScope,
        pinSearchPathEachQuery: true,
        sql: 'SELECT broken',
      });
      throw new Error('expected query to fail');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(AggregateError);
      expect(error instanceof AggregateError ? error.errors : []).toEqual([
        queryError,
        rollbackError,
      ]);
    }
  });
});

describe('pgRawQueryWithSearchPathPin', () => {
  test('wraps parameterized native $1 queries in BEGIN/SET LOCAL/COMMIT', async () => {
    const { calls, client } = createRecordingClient();
    const args: PgRawSearchPathPinQueryArgs = {
      queryable: client,
      execQuery: client.query,
      dbScope: testScope,
      pinSearchPathEachQuery: true,
      text: 'SELECT 1 FROM verification WHERE identifier = $1',
      values: ['oauth-state'],
    };
    await pgRawQueryWithSearchPathPin(args);
    expect(calls).toHaveLength(4);
    expect(calls[0]?.text).toBe('BEGIN');
    expect(calls[1]?.text).toContain('SET LOCAL search_path TO');
    expect(calls[2]?.text).toBe(
      'SELECT 1 FROM verification WHERE identifier = $1'
    );
    expect(calls[2]?.vals).toEqual(['oauth-state']);
    expect(calls[3]?.text).toBe('COMMIT');
  });
});
