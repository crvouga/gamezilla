import { expect, test } from 'bun:test';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { getRequestReadScope } from '@pkgs/sql-client-root-shared-ts/statement-cache';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createMutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import { ensureFrameworkSchema } from '@pkgs/sync-engine-client-ts/local-schema';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { syncEngineLocalSchema } from '@pkgs/sync-engine-shared-ts/tables';

function objectSchema<T>(
  parse: (value: unknown) => T,
  onValidate?: () => void
) {
  return {
    '~standard': {
      version: 1 as const,
      vendor: 'test',
      validate(value: unknown) {
        onValidate?.();
        return { value: parse(value) };
      },
    },
  };
}

function readStringField(value: unknown, key: string): string {
  if (typeof value === 'object' && value !== null && key in value) {
    const field: unknown = Reflect.get(value, key);
    if (typeof field === 'string') return field;
  }
  throw new Error(`Missing string field ${key}`);
}

function createInstrumentedClient(inner: SqlClient) {
  const statements: string[] = [];
  let transactions = 0;
  let outerQueries = 0;
  const wrapTx = (tx: SqlClient): SqlClient => ({
    connect: () => tx.connect(),
    disconnect: () => tx.disconnect(),
    prepare: (q) => tx.prepare(q),
    transaction: (fn) => tx.transaction(fn),
    query: (q) => {
      statements.push(q.sql.trim());
      return tx.query(q);
    },
    run: (q) => {
      statements.push(q.sql.trim());
      return tx.run(q);
    },
  });
  const db: SqlClient = {
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    prepare: (q) => inner.prepare(q),
    query: (q) => {
      outerQueries += 1;
      statements.push(q.sql.trim());
      return inner.query(q);
    },
    run: (q) => {
      statements.push(q.sql.trim());
      return inner.run(q);
    },
    transaction: (fn) => {
      transactions += 1;
      return inner.transaction((tx) => fn(wrapTx(tx)));
    },
  };
  return {
    db,
    statements,
    counts: () => ({ transactions, outerQueries }),
    reset: () => {
      statements.length = 0;
      transactions = 0;
      outerQueries = 0;
    },
  };
}

function makeEnv() {
  let id = 0;
  const createId = () =>
    `00000000-0000-4000-8000-${(++id).toString(16).padStart(12, '0')}`;
  return {
    actorId: 'alice',
    accountId: 'alice',
    deviceId: 'device-1',
    isAnon: false,
    now: () => new Date('2026-12-08T12:00:00.000Z'),
    createId,
  };
}

async function openNotesDb() {
  const inner = SqlClientImplMockingbirdSqlite.open();
  await inner.connect();
  await ensureFrameworkSchema(inner);
  const notesTable = defineTable({
    domain: 'notes',
    name: 'notes',
    columns: { body: 'text' },
  });
  await reconcileSqliteSchema(inner, registerTables([notesTable]));
  return inner;
}

test('local-write executes without pre-check ID SELECT, separate MAX(seq) SELECT, DELETE before peer upsert, or missing request scope', async () => {
  const inner = await openNotesDb();

  let sawScope = false;
  const writeNote = defineMutation({
    name: 'writeNote',
    args: objectSchema((v) => ({
      id: readStringField(v, 'id'),
      body: readStringField(v, 'body'),
    })),
    async run({ tx }, args) {
      sawScope = getRequestReadScope(tx) !== undefined;
      await tx.run(sql`
        INSERT INTO notes (id, body)
        VALUES (${args.id}, ${args.body})
        ON CONFLICT (id) DO UPDATE SET body = excluded.body
      `);
    },
  });

  const env = makeEnv();
  const spy = createInstrumentedClient(inner);
  const client = createMutationClient({
    db: spy.db,
    env,
    createId: env.createId,
    ids: { clientId: 'device-1' },
    connectivity: { isOnline: () => true },
  });

  try {
    spy.reset();
    const res = await client.mutate(writeNote, { id: 'n1', body: 'hello' });
    expect(res.ok).toBe(true);
    expect(sawScope).toBe(true);
    expect(spy.counts()).toEqual({ transactions: 1, outerQueries: 0 });
    expect(
      spy.statements.some((s) =>
        /SELECT\s+id\s+FROM\s+sync_engine_mutations\s+WHERE\s+id\s*=/i.test(s)
      )
    ).toBe(false);
    expect(
      spy.statements.some((s) =>
        /SELECT\s+COALESCE\(MAX\(seq\),\s*0\)\s*\+\s*1\s+AS\s+next\s+FROM\s+sync_engine_mutations/i.test(
          s
        )
      )
    ).toBe(false);
    expect(
      spy.statements.some((s) =>
        /DELETE\s+FROM\s+sync_engine_optimistic_peer_rows/i.test(s)
      )
    ).toBe(false);
  } finally {
    await inner.disconnect();
  }
});

test('pendingUx pending mutation parses args once and checks pending choice inside the single transaction', async () => {
  const inner = SqlClientImplMockingbirdSqlite.open();
  await inner.connect();
  await ensureFrameworkSchema(inner);

  let parseCount = 0;
  const countedSchema = objectSchema(
    (v) => ({ move: readStringField(v, 'move') }),
    () => {
      parseCount += 1;
    }
  );

  const pendingMove = defineMutation({
    name: 'pendingMove',
    requiresOnline: true,
    pendingUx: 'pending',
    args: countedSchema,
    async run() {},
  });

  const env = makeEnv();
  const spy = createInstrumentedClient(inner);
  const client = createMutationClient({
    db: spy.db,
    env,
    createId: env.createId,
    ids: { clientId: 'device-1' },
    connectivity: { isOnline: () => true },
  });

  try {
    spy.reset();
    const first = await client.mutate(pendingMove, { move: 'e2e4' });
    expect(first.ok).toBe(true);
    expect(parseCount).toBe(1);
    expect(spy.counts()).toEqual({ transactions: 1, outerQueries: 0 });

    spy.reset();
    parseCount = 0;
    const duplicate = await client.mutate(pendingMove, { move: 'e2e4' });
    expect(duplicate).toEqual(first);
    expect(parseCount).toBe(1);
    expect(spy.counts()).toEqual({ transactions: 1, outerQueries: 0 });
  } finally {
    await inner.disconnect();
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
