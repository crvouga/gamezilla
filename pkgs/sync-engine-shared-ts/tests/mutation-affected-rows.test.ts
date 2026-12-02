import { Database, type SQLQueryBindings } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import type { Sql, Value } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';

function bindable(value: Value): SQLQueryBindings {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return value;
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
}

function sqliteMutationDb(database: Database): MutationDb {
  return {
    query: async <T extends Record<string, unknown>>(query: Sql<T>) =>
      database
        .query<T, SQLQueryBindings[]>(query.sql)
        .all(...query.values.map(bindable)),
    run: async (query: Sql<unknown>) => {
      const result = database
        .query(query.sql)
        .run(...query.values.map(bindable));
      return {
        changes: result.changes,
        lastInsertRowid: Number(result.lastInsertRowid),
      };
    },
  };
}

// regression: mutation-write-zero-affected-rows
test('mutation writes preserve affected row counts for conditional updates', async () => {
  const database = new Database(':memory:');
  database.run(
    'CREATE TABLE puzzles (id TEXT PRIMARY KEY, edition INTEGER NOT NULL, updated_at TEXT)'
  );
  database.run("INSERT INTO puzzles (id, edition) VALUES ('river', 0)");
  const wrapped = wrapMutationDb(sqliteMutationDb(database), {
    actorId: 'alice',
    deviceId: 'phone',
    accountId: 'alice',
    isAnon: false,
    now: () => new Date('2026-10-23T00:00:00.000Z'),
    createId: () => 'id',
  });
  const statement = sql`UPDATE puzzles SET edition = ${1} WHERE id = ${'river'} AND edition = ${0}`;
  expect((await wrapped.tx.run(statement)).changes).toBe(1);
  expect(wrapped.getCapture().images['puzzles']).toHaveLength(1);
  expect((await wrapped.tx.run(statement)).changes).toBe(0);
});
