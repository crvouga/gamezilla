import { describe, expect, test } from 'bun:test';
import { createPostgresPort } from '@pkgs/db-indexes-postgres-shared-ts/create-postgres-port';
import { reconcileIndexes } from '@pkgs/db-indexes-root-shared-ts/reconcile';
import type { Candidate, Stmt } from '@pkgs/db-indexes-root-shared-ts/types';
import { asOwnedIndexName } from '@pkgs/db-indexes-root-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';

const FIXED_CLOCK = { now: () => 1_700_000_000_000 };

const RETIRED_INDEX = asOwnedIndexName('autoidx_auth_account_devices_08f0066d');

const SAMPLE_CANDIDATE: Candidate = {
  name: asOwnedIndexName('autoidx_notes_abcd1234'),
  definition: {
    table: 'notes',
    columns: [{ name: 'user_id', order: 'asc' }],
    include: [],
    predicate: null,
  },
  sourceQuery: 'q',
  sourceStatementIndex: 0,
  weight: 1,
};

const SAMPLE_STMTS: readonly Stmt[] = [
  {
    sql: 'SELECT id FROM notes WHERE user_id = ?',
    text: "SELECT id FROM notes WHERE user_id = 'u1'",
    fingerprint: 'fp1',
  },
];

function isRow<T extends Record<string, unknown>>(
  row: Record<string, unknown>
): row is T {
  return typeof row === 'object';
}

function createStubClient(handlers: {
  readonly query: (sql: string) => Record<string, unknown>[];
  readonly run?: (sql: string) => void;
}): { readonly client: SqlClient; readonly ran: string[] } {
  const ran: string[] = [];
  const client: SqlClient = {
    connect: async () => {},
    disconnect: async () => {},
    query: async <T extends Record<string, unknown>>(q: Sql<T>): Promise<T[]> =>
      handlers.query(q.sql).filter(isRow<T>),
    run: async (q: Sql<unknown>) => {
      ran.push(q.sql);
      handlers.run?.(q.sql);
      return { changes: 0, lastInsertRowid: 0 };
    },
    transaction: async <T>(fn: (tx: SqlClient) => Promise<T>) => fn(client),
    prepare: () => {
      throw new Error('prepare not implemented in stub');
    },
  };
  return { client, ran };
}

async function qualifiesHypopgCallsWithExtensionSchema() {
  let explainCalls = 0;
  const { client, ran } = createStubClient({
    query: (sql) => {
      if (sql.includes('FROM pg_extension')) {
        return [{ nspname: 'extensions' }];
      }
      if (sql.startsWith('EXPLAIN (FORMAT JSON)')) {
        explainCalls += 1;
        const cost = explainCalls === 1 ? 100 : 10;
        return [{ 'QUERY PLAN': [{ Plan: { 'Total Cost': cost } }] }];
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  });

  const port = createPostgresPort(client, { clock: FIXED_CLOCK });
  const evals = await port.evaluateCandidates(SAMPLE_STMTS, [SAMPLE_CANDIDATE]);

  expect(evals).toEqual([
    {
      candidateName: SAMPLE_CANDIDATE.name,
      improvement: 10,
      baselineCost: 100,
      withIndexCost: 10,
      lowConfidence: false,
    },
  ]);
  expect(ran).toEqual([
    'SELECT "extensions".hypopg_reset()',
    expect.stringContaining('SELECT "extensions".hypopg_create_index('),
    'SELECT "extensions".hypopg_reset()',
  ]);
}

async function fallsBackWhenHypopgResetNotCallable() {
  const { client, ran } = createStubClient({
    query: (sql) => {
      if (sql.includes('FROM pg_extension')) {
        return [{ nspname: 'extensions' }];
      }
      throw new Error(`unexpected query: ${sql}`);
    },
    run: (sql) => {
      if (sql.includes('hypopg_reset')) {
        throw new Error('function "extensions".hypopg_reset() does not exist');
      }
    },
  });

  const port = createPostgresPort(client, { clock: FIXED_CLOCK });
  const evals = await port.evaluateCandidates(SAMPLE_STMTS, [SAMPLE_CANDIDATE]);

  expect(evals).toEqual([
    {
      candidateName: SAMPLE_CANDIDATE.name,
      improvement: 1,
      baselineCost: 1,
      withIndexCost: 1,
      lowConfidence: true,
    },
  ]);
  expect(ran).toEqual(['SELECT "extensions".hypopg_reset()']);
}

async function skipsResetWhenBaselineExplainFails() {
  const { client, ran } = createStubClient({
    query: (sql) => {
      if (sql.includes('FROM pg_extension')) {
        return [{ nspname: 'public' }];
      }
      if (sql.startsWith('EXPLAIN (FORMAT JSON)')) {
        throw new Error('syntax error at or near "?"');
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  });

  const port = createPostgresPort(client, { clock: FIXED_CLOCK });
  const evals = await port.evaluateCandidates(SAMPLE_STMTS, [SAMPLE_CANDIDATE]);

  expect(evals[0]?.lowConfidence).toBe(true);
  expect(ran).toEqual(['SELECT "public".hypopg_reset()']);
}

async function resetsHypopgWhenSecondExplainFails() {
  let explainCalls = 0;
  const { client, ran } = createStubClient({
    query: (sql) => {
      if (sql.includes('FROM pg_extension')) {
        return [{ nspname: 'public' }];
      }
      if (sql.startsWith('EXPLAIN (FORMAT JSON)')) {
        explainCalls += 1;
        if (explainCalls === 1) {
          return [{ 'QUERY PLAN': [{ Plan: { 'Total Cost': 50 } }] }];
        }
        throw new Error('planner error');
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  });

  const port = createPostgresPort(client, { clock: FIXED_CLOCK });
  const evals = await port.evaluateCandidates(SAMPLE_STMTS, [SAMPLE_CANDIDATE]);

  expect(evals[0]?.lowConfidence).toBe(true);
  expect(ran).toEqual([
    'SELECT "public".hypopg_reset()',
    expect.stringContaining('SELECT "public".hypopg_create_index('),
    'SELECT "public".hypopg_reset()',
  ]);
}

async function installsHypopgWhenAvailable() {
  let installed = false;
  let explainCalls = 0;
  const { client, ran } = createStubClient({
    query: (sql) => {
      if (sql.includes('FROM pg_extension')) {
        return installed ? [{ nspname: 'public' }] : [];
      }
      if (sql.includes('FROM pg_available_extensions')) {
        return [{ default_version: '1.4.0' }];
      }
      if (sql.startsWith('EXPLAIN (FORMAT JSON)')) {
        explainCalls += 1;
        const cost = explainCalls === 1 ? 80 : 20;
        return [{ 'QUERY PLAN': [{ Plan: { 'Total Cost': cost } }] }];
      }
      throw new Error(`unexpected query: ${sql}`);
    },
    run: (sql) => {
      if (sql === 'CREATE EXTENSION IF NOT EXISTS hypopg') {
        installed = true;
      }
    },
  });

  const port = createPostgresPort(client, { clock: FIXED_CLOCK });
  const evals = await port.evaluateCandidates(SAMPLE_STMTS, [SAMPLE_CANDIDATE]);

  expect(evals[0]?.lowConfidence).toBe(false);
  expect(evals[0]?.improvement).toBe(4);
  expect(ran).toEqual([
    'CREATE EXTENSION IF NOT EXISTS hypopg',
    'SELECT "public".hypopg_reset()',
    expect.stringContaining('SELECT "public".hypopg_create_index('),
    'SELECT "public".hypopg_reset()',
  ]);
}

async function reconcilesRetiredIndex() {
  let indexExists = true;
  const { client } = createStubClient({
    query: (sql) => {
      if (sql.includes('pg_get_indexdef')) {
        return indexExists
          ? [
              {
                indexname: RETIRED_INDEX,
                tablename: 'auth_account_devices',
                indexdef: 'CREATE INDEX ON auth_account_devices (account_id)',
                indisunique: false,
                indisprimary: false,
                indisvalid: true,
              },
            ]
          : [];
      }
      if (sql.includes('pg_description')) {
        return indexExists
          ? [
              {
                indexname: RETIRED_INDEX,
                description: JSON.stringify({
                  name: RETIRED_INDEX,
                  deprecatedAt: 1,
                  usageAtDeprecation: 0,
                }),
              },
            ]
          : [];
      }
      if (sql.includes('SELECT current_schema()')) {
        return [{ nspname: 'public' }];
      }
      return [];
    },
    run: (sql) => {
      if (sql.startsWith('DROP INDEX')) indexExists = false;
      if (sql.startsWith('COMMENT ON INDEX') && !indexExists) {
        throw Object.assign(
          new Error(`relation "${RETIRED_INDEX}" does not exist`),
          { code: '42P01' }
        );
      }
    },
  });
  const db = createPostgresPort(client, { clock: FIXED_CLOCK });
  const report = await reconcileIndexes({
    manifest: { version: 1, queries: [] },
    db,
    clock: FIXED_CLOCK,
  });

  expect(report.completed.map(({ kind, name }) => ({ kind, name }))).toEqual([
    { kind: 'drop', name: RETIRED_INDEX },
  ]);
  expect(report.failed).toEqual([]);
  expect(await db.readOwnedMeta()).toEqual([]);
}

describe('postgres owned index metadata', () => {
  test(
    'reconciles a retired index after Postgres drops its comment',
    reconcilesRetiredIndex
  );

  test('ignores metadata from indexes outside the current schema', async () => {
    const { client } = createStubClient({
      query: (sql) =>
        sql.includes('n.oid = i.relnamespace') &&
        sql.includes('n.nspname = current_schema()')
          ? []
          : [{ indexname: RETIRED_INDEX, description: null }],
    });
    const db = createPostgresPort(client, { clock: FIXED_CLOCK });
    expect(await db.readOwnedMeta()).toEqual([]);
  });

  test.each([
    { payload: '{}', code: '42P01' },
    { payload: '', code: '42501' },
  ])(
    'surfaces comment errors outside missing-index cleanup (%j)',
    async ({ payload, code }) => {
      const failure = Object.assign(new Error('comment failed'), { code });
      const { client, ran } = createStubClient({
        query: () => [{ nspname: 'app"schema' }],
        run: () => {
          throw failure;
        },
      });
      const db = createPostgresPort(client, { clock: FIXED_CLOCK });
      await expect(
        db.writeOwnedMeta({
          name: RETIRED_INDEX,
          deprecatedAt: null,
          usageAtDeprecation: null,
          payload,
        })
      ).rejects.toBe(failure);
      expect(ran[0]).toStartWith(
        `COMMENT ON INDEX "app""schema"."${RETIRED_INDEX}"`
      );
    }
  );
});

describe('postgres port contract', () => {
  test('createPostgresPort is exported', () => {
    expect(typeof createPostgresPort).toBe('function');
  });
  test(
    'qualifies hypopg calls with the schema from pg_extension',
    qualifiesHypopgCallsWithExtensionSchema
  );
  test(
    'falls back to low-confidence evals when hypopg_reset is not callable',
    fallsBackWhenHypopgResetNotCallable
  );
  test(
    'skips hypopg_reset when baseline EXPLAIN fails before hypopg_create_index',
    skipsResetWhenBaselineExplainFails
  );
  test(
    'resets hypopg when second EXPLAIN fails after hypopg_create_index',
    resetsHypopgWhenSecondExplainFails
  );
  test(
    'installs hypopg when available but not yet created',
    installsHypopgWhenAvailable
  );
});
