import { Database } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { createRecordingSqlClient } from '@pkgs/db-schema-root-shared-ts/fake-sql-client';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { readSqliteCatalog } from '@pkgs/db-schema-sqlite-shared-ts/catalog';
import { sqlite } from '@pkgs/db-schema-sqlite-shared-ts/driver';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import { raw } from '@pkgs/sql-root-shared-ts/sql';

function openMemoryClient() {
  const db = new Database(':memory:');
  const client = new SqlClientImplBunSqlite(db);
  return { db, client };
}

function notesSchema(
  columns: Record<string, 'text' | 'integer'>,
  options?: {
    readonly retiredColumns?: readonly {
      name: string;
      type: 'text' | 'integer';
      note: string;
    }[];
    readonly uniqueIndexes?: readonly (string | readonly string[])[];
  }
) {
  return registerTables([
    defineTable({
      domain: 'notes',
      name: 'notes',
      columns,
      ...(options?.retiredColumns !== undefined
        ? { retiredColumns: options.retiredColumns }
        : {}),
      ...(options?.uniqueIndexes !== undefined
        ? { uniqueIndexes: options.uniqueIndexes }
        : {}),
    }),
  ]);
}

async function emptyThenReconcileTwiceIsNoopOnSecondRun() {
  const { client } = openMemoryClient();
  const schema = notesSchema({ body: 'text', title: 'text' });

  await sqlite(schema, client).reconcile();

  const recording = createRecordingSqlClient(client);
  await sqlite(schema, recording).reconcile();
  expect(recording.runCalls.length).toBe(0);
}

async function accreteAColumnAndReconcile() {
  const { client } = openMemoryClient();
  const v1 = notesSchema({ body: 'text' });
  await sqlite(v1, client).reconcile();

  const v2 = notesSchema({ body: 'text', title: 'text' });
  await sqlite(v2, client).reconcile();

  const catalog = await readSqliteCatalog(client);
  expect(
    catalog.tables.get('notes')?.columns.some((c) => c.name === 'title')
  ).toBe(true);
}

async function preservesUndeclaredLocalColumnsAndNeverDropsUndeclaredTables() {
  const { client } = openMemoryClient();
  await reconcileSqliteSchema(
    client,
    registerTables([
      defineTable({ domain: 'ghost', name: 'ghost', columns: {} }),
    ])
  );
  await sqlite(
    notesSchema({ body: 'text', extra: 'text' }),
    client
  ).reconcile();
  await client.run(
    raw(`INSERT INTO notes (id, body, extra) VALUES ('1', 'hi', 'keep')`)
  );

  await sqlite(notesSchema({ body: 'text' }), client).reconcile();

  const row = await client.query<{ extra: string }>(
    raw(`SELECT extra FROM notes WHERE id = '1'`)
  );
  expect(row[0]?.extra).toBe('keep');
  const catalog = await readSqliteCatalog(client);
  expect(catalog.allTableNames.has('ghost')).toBe(true);
  expect(
    catalog.tables.get('notes')?.columns.some((c) => c.name === 'extra')
  ).toBe(true);
}

async function tombstonedColumnKeepsItsColumnAndDataThenConverges() {
  const { client } = openMemoryClient();
  await sqlite(
    notesSchema({ body: 'text', old_field: 'text' }),
    client
  ).reconcile();
  await client.run(
    raw(`INSERT INTO notes (id, body, old_field) VALUES ('1', 'hi', 'keep')`)
  );

  const schema = notesSchema(
    { body: 'text' },
    {
      retiredColumns: [
        { name: 'old_field', type: 'text', note: 'no longer used' },
      ],
    }
  );
  await sqlite(schema, client).reconcile();
  const rows = await client.query<{ body: string; old_field: string }>(
    raw(`SELECT body, old_field FROM notes WHERE id = '1'`)
  );
  expect(rows).toEqual([{ body: 'hi', old_field: 'keep' }]);

  const recording = createRecordingSqlClient(client);
  await sqlite(schema, recording).reconcile();
  expect(recording.runCalls.length).toBe(0);
}

function injectFailureOnSecondStatement(client: SqlClientImplBunSqlite): void {
  const transaction = client.transaction.bind(client);
  client.transaction = (fn) =>
    transaction((tx) => {
      const run = tx.run.bind(tx);
      let statements = 0;
      tx.run = async (query) => {
        statements += 1;
        if (statements === 2) throw new Error('injected failure');
        return run(query);
      };
      return fn(tx);
    });
}

async function failureAfterFirstDdlLeavesDatabaseExactlyAsItWas() {
  // regression: sqlite-reconcile-partial-schema-on-failure
  const { client } = openMemoryClient();
  await sqlite(notesSchema({ body: 'text' }), client).reconcile();
  await client.run(raw(`INSERT INTO notes (id, body) VALUES ('1', 'hi')`));
  const before = await readSqliteCatalog(client);

  injectFailureOnSecondStatement(client);

  const grown = notesSchema({ body: 'text', title: 'text', detail: 'text' });
  await expect(sqlite(grown, client).reconcile()).rejects.toThrow(
    'injected failure'
  );

  const after = await readSqliteCatalog(client);
  expect(after.tables.get('notes')?.columns).toEqual(
    before.tables.get('notes')?.columns
  );
  expect(
    await client.query(
      raw<{ id: string; body: string }>(`SELECT id, body FROM notes`)
    )
  ).toEqual([{ id: '1', body: 'hi' }]);
}

async function uniqueIndexesEmitAUniqueIndex() {
  const { client } = openMemoryClient();
  const schema = notesSchema(
    { body: 'text', slug: 'text' },
    { uniqueIndexes: ['slug'] }
  );
  await sqlite(schema, client).reconcile();
  const catalog = await readSqliteCatalog(client);
  expect(catalog.indexes.some((ix) => ix.name.startsWith('ux_'))).toBe(true);
}

async function declaredOnlyLeavesUndeclaredTablesAlone() {
  const { client } = openMemoryClient();
  await reconcileSqliteSchema(
    client,
    registerTables([
      defineTable({
        domain: 'sync_engine',
        name: 'sync_engine_mutations',
        columns: {},
      }),
    ])
  );
  await sqlite(notesSchema({ body: 'text' }), client).reconcile();
  const catalog = await readSqliteCatalog(client);
  expect(catalog.allTableNames.has('sync_engine_mutations')).toBe(true);
  expect(catalog.allTableNames.has('notes')).toBe(true);
}

describe('sqlite reconcile integration', () => {
  test(
    'empty then reconcile twice is noop on second run',
    emptyThenReconcileTwiceIsNoopOnSecondRun
  );
  test('accrete a column and reconcile', accreteAColumnAndReconcile);
  test(
    'preserves undeclared local columns and never drops undeclared tables',
    preservesUndeclaredLocalColumnsAndNeverDropsUndeclaredTables
  );
  test(
    'tombstoned column keeps its column and data, then converges',
    tombstonedColumnKeepsItsColumnAndDataThenConverges
  );
  test(
    'a failure after the first DDL statement leaves the database exactly as it was',
    failureAfterFirstDdlLeavesDatabaseExactlyAsItWas
  );
  test('uniqueIndexes emit a UNIQUE INDEX', uniqueIndexesEmitAUniqueIndex);
  test(
    'declared-only leaves undeclared tables alone',
    declaredOnlyLeavesUndeclaredTablesAlone
  );
});
