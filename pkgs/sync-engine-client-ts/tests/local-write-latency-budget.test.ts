import { expect, test } from 'bun:test';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { getRequestReadScope } from '@pkgs/sql-client-root-shared-ts/statement-cache';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createMutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import { ensureFrameworkSchema } from '@pkgs/sync-engine-client-ts/local-schema';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { syncEngineLocalSchema } from '@pkgs/sync-engine-shared-ts/tables';

const budgetNotes = defineTable({
  domain: 'budget',
  name: 'budget_notes',
  columns: {
    body: 'text',
  },
});
const budgetSchema = registerTables([budgetNotes]);

function noteArgsSchema() {
  return {
    '~standard': {
      version: 1 as const,
      vendor: 'test',
      validate: (value: unknown) => {
        if (
          typeof value === 'object' &&
          value !== null &&
          'id' in value &&
          'body' in value &&
          typeof value.id === 'string' &&
          typeof value.body === 'string'
        ) {
          return { value: { id: value.id, body: value.body } };
        }
        return { issues: [{ message: 'invalid note args' }] };
      },
    },
  };
}

function moveArgsSchema(onValidate: () => void) {
  return {
    '~standard': {
      version: 1 as const,
      vendor: 'test',
      validate: (value: unknown) => {
        onValidate();
        if (
          typeof value === 'object' &&
          value !== null &&
          'move' in value &&
          typeof value.move === 'string'
        ) {
          return { value: { move: value.move } };
        }
        return { issues: [{ message: 'invalid move args' }] };
      },
    },
  };
}

type RecordedStatement = {
  readonly kind: 'query' | 'run';
  readonly inTx: boolean;
  readonly sql: string;
};

function wrapTxClient(
  tx: SqlClient,
  statements: RecordedStatement[]
): SqlClient {
  const wrapped: SqlClient = {
    connect: () => tx.connect(),
    disconnect: () => tx.disconnect(),
    query: async <T extends Record<string, unknown>>(q: Sql<T>) => {
      statements.push({ kind: 'query', inTx: true, sql: q.sql });
      return tx.query(q);
    },
    run: async (q: Sql<unknown>) => {
      statements.push({ kind: 'run', inTx: true, sql: q.sql });
      return tx.run(q);
    },
    prepare: (q) => tx.prepare(q),
    transaction: (fn) => fn(wrapped),
  };
  return wrapped;
}

function instrumentDb(inner: SqlClient) {
  const statements: RecordedStatement[] = [];
  let txCount = 0;
  const db: SqlClient = {
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    query: async <T extends Record<string, unknown>>(q: Sql<T>) => {
      statements.push({ kind: 'query', inTx: false, sql: q.sql });
      return inner.query(q);
    },
    run: async (q: Sql<unknown>) => {
      statements.push({ kind: 'run', inTx: false, sql: q.sql });
      return inner.run(q);
    },
    prepare: (q) => inner.prepare(q),
    transaction: async (fn) => {
      txCount += 1;
      return inner.transaction((tx) => fn(wrapTxClient(tx, statements)));
    },
  };
  return { db, statements, txCount: () => txCount };
}

async function openFixture() {
  const raw = SqlClientImplMockingbirdSqlite.open();
  await raw.connect();
  await ensureFrameworkSchema(raw);
  await reconcileSqliteSchema(raw, budgetSchema);
  let seq = 0;
  const createId = () =>
    `00000000-0000-4000-8000-${(++seq).toString(16).padStart(12, '0')}`;
  const env = {
    actorId: 'alice',
    accountId: 'alice',
    deviceId: 'device-1',
    isAnon: false,
    now: () => new Date('2026-12-09T00:00:00.000Z'),
    createId,
  };
  return { raw, env, createId };
}

function assertCompactOptimisticSql(
  statements: readonly RecordedStatement[]
): void {
  expect(
    statements.some((s) =>
      /SELECT\s+id\s+FROM\s+sync_engine_mutations\s+WHERE\s+id\s*=/i.test(s.sql)
    )
  ).toBe(false);
  expect(
    statements.some(
      (s) => /MAX\(seq\)/i.test(s.sql) && !/WHERE\s+client_id\s*=/i.test(s.sql)
    )
  ).toBe(false);
  expect(
    statements.some((s) =>
      /DELETE\s+FROM\s+"?sync_engine_optimistic_peer_rows"?/i.test(s.sql)
    )
  ).toBe(false);
  expect(statements).toHaveLength(6);
}

test('optimistic local write attaches request read scope and avoids id probe, full-table seq scan, and peer-row delete', async () => {
  const { raw, env, createId } = await openFixture();
  try {
    let sawScope = false;
    const saveNote = defineMutation({
      name: 'saveNoteBudget',
      args: noteArgsSchema(),
      async run({ tx }, args) {
        sawScope = getRequestReadScope(tx) !== undefined;
        await tx.run(sql`
          INSERT INTO budget_notes (id, body)
          VALUES (${args.id}, ${args.body})
          ON CONFLICT (id) DO UPDATE SET body = excluded.body
        `);
      },
    });
    const tracked = instrumentDb(raw);
    const client = createMutationClient({
      db: tracked.db,
      env,
      ids: { clientId: 'device-1' },
      connectivity: { isOnline: () => true },
      createId,
    });
    expect((await client.mutate(saveNote, { id: 'n1', body: 'a' })).ok).toBe(
      true
    );
    expect(sawScope).toBe(true);
    expect((await client.mutate(saveNote, { id: 'n1', body: 'b' })).ok).toBe(
      true
    );
    assertCompactOptimisticSql(tracked.statements);
    const stored = await raw.query(sql<{ seq: number; client_id: string }>`
      SELECT seq, client_id FROM sync_engine_mutations ORDER BY seq ASC
    `);
    expect(stored).toEqual([
      { seq: 1, client_id: 'device-1' },
      { seq: 2, client_id: 'device-1' },
    ]);
  } finally {
    await raw.disconnect();
  }
});

test('pendingUx mutation parses args once and checks pending choice inside the transaction', async () => {
  const { raw, env, createId } = await openFixture();
  try {
    const tracked = instrumentDb(raw);
    let parseCalls = 0;
    const pendingMove = defineMutation({
      name: 'pendingMoveBudget',
      pendingUx: 'pending',
      requiresOnline: true,
      args: moveArgsSchema(() => {
        parseCalls += 1;
      }),
      async run() {},
    });
    const client = createMutationClient({
      db: tracked.db,
      env,
      ids: { clientId: 'device-1' },
      connectivity: { isOnline: () => true },
      createId,
    });
    const res1 = await client.mutate(pendingMove, { move: 'e2e4' });
    expect(res1.ok).toBe(true);
    expect(parseCalls).toBe(1);
    expect(tracked.statements.filter((s) => !s.inTx)).toHaveLength(0);
    expect(tracked.txCount()).toBe(1);
    expect(await client.mutate(pendingMove, { move: 'e2e4' })).toEqual(res1);
  } finally {
    await raw.disconnect();
  }
});

test('sync_engine_mutations declares composite indexes for pending choice lookup and inline next seq', () => {
  expect(syncEngineLocalSchema._declared.indexes).toContainEqual([
    'sync_engine_mutations',
    'client_id',
    'name',
    'seq',
  ]);
  expect(syncEngineLocalSchema._declared.indexes).toContainEqual([
    'sync_engine_mutations',
    'client_id',
    'seq',
  ]);
});
