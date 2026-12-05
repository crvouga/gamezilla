import { Database, type SQLQueryBindings } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { createRecordingSqlClient } from '@pkgs/db-schema-root-shared-ts/fake-sql-client';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { Sql, Value } from '@pkgs/sql-root-shared-ts/sql';

function toBinding(value: Value): SQLQueryBindings {
  if (value === undefined || value === null) return null;
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    value instanceof Uint8Array
  ) {
    return value;
  }
  return assert.fail('SQLite binding must be a scalar or bytes', {
    valueType: typeof value,
  });
}

function toBindings(values: readonly Value[]): SQLQueryBindings[] {
  return values.map(toBinding);
}

function openSqlite() {
  const db = new Database(':memory:');
  db.run('PRAGMA foreign_keys = ON');
  const client = createRecordingSqlClient({
    query: <T extends Record<string, unknown>>(q: Sql<T>): Promise<T[]> =>
      Promise.resolve(
        db.query<T, SQLQueryBindings[]>(q.sql).all(...toBindings(q.values))
      ),
    run: (q) => {
      const result = db
        .query<unknown, SQLQueryBindings[]>(q.sql)
        .run(...toBindings(q.values));
      return Promise.resolve({
        changes: result.changes,
        lastInsertRowid: Number(result.lastInsertRowid),
      });
    },
  });
  return { db, client };
}

const notesSlice = registerTables([
  defineTable({
    domain: 'notes',
    name: 'notes',
    columns: { body: 'text' },
    indexes: ['body'],
  }),
  defineTable({
    domain: 'notes',
    name: 'notes_tags',
    columns: { note_id: 'text', label: 'text' },
    uniqueIndexes: [['note_id', 'label']],
  }),
]);

function addUnrelatedTables(db: Database, count: number): void {
  for (let i = 0; i < count; i++) {
    db.run(`CREATE TABLE other_${i} (id TEXT PRIMARY KEY, a TEXT, b TEXT)`);
    db.run(`CREATE INDEX other_${i}_a ON other_${i} (a)`);
    db.run(`CREATE UNIQUE INDEX other_${i}_b ON other_${i} (b)`);
  }
}

function rows(db: Database, table: string): unknown[] {
  return db.query(`SELECT * FROM "${table}" ORDER BY 1`).all();
}

function schemaSql(db: Database): unknown[] {
  return db
    .query(`SELECT type, name, sql FROM sqlite_master ORDER BY type, name`)
    .all();
}

describe('declared-only reconcile reads only what it owns', () => {
  test('steady-state work is the same with or without unrelated tables', async () => {
    // regression: sqlite-declared-only-reads-unrelated-tables
    const alone = openSqlite();
    await reconcileSqliteSchema(alone.client, notesSlice);
    alone.client.clear();
    await reconcileSqliteSchema(alone.client, notesSlice);

    const crowded = openSqlite();
    addUnrelatedTables(crowded.db, 40);
    await reconcileSqliteSchema(crowded.client, notesSlice);
    crowded.client.clear();
    await reconcileSqliteSchema(crowded.client, notesSlice);

    expect(crowded.client.calls).toEqual(alone.client.calls);
    expect(crowded.client.runCalls).toEqual([]);
  });

  test('an unrelated table whose name is not a plain identifier does not stop boot', async () => {
    // regression: sqlite-declared-only-reads-unrelated-tables
    const { db, client } = openSqlite();
    db.run(`CREATE TABLE "legacy-cache" (k TEXT PRIMARY KEY, v TEXT)`);
    db.run(`CREATE INDEX "legacy-cache by value" ON "legacy-cache" (v)`);
    db.run(`INSERT INTO "legacy-cache" VALUES ('a', 'kept')`);
    const before = schemaSql(db).filter((r) =>
      JSON.stringify(r).includes('legacy-cache')
    );

    await reconcileSqliteSchema(client, notesSlice);
    await reconcileSqliteSchema(client, notesSlice);

    expect(
      schemaSql(db).filter((r) => JSON.stringify(r).includes('legacy-cache'))
    ).toEqual(before);
    expect(rows(db, 'legacy-cache')).toEqual([{ k: 'a', v: 'kept' }]);
    expect(rows(db, 'notes')).toEqual([]);
    expect(rows(db, 'notes_tags')).toEqual([]);
  });
});
