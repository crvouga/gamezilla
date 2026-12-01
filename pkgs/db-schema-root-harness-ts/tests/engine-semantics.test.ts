import { Database } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { createMockingbirdPostgresTestClient } from '@pkgs/db-schema-postgres-server-ts/mockingbird-postgres-test-client';
import {
  POSTGRES_CAPS,
  SQLITE_CAPS,
} from '@pkgs/db-schema-root-shared-ts/dialect-caps';
import { raw } from '@pkgs/sql-root-shared-ts/sql';

function sqliteRows(db: Database, text: string): unknown[] {
  return db.query(text).all();
}

describe('capability model: facts about the real SQLite engine the reconcilers rely on', () => {
  test('DDL is transactional, so a failed plan leaves no partial schema', () => {
    const db = new Database(':memory:');
    db.run('BEGIN');
    db.run('CREATE TABLE t (id TEXT PRIMARY KEY) STRICT');
    db.run('ALTER TABLE t ADD COLUMN extra TEXT');
    db.run('ROLLBACK');
    expect(
      sqliteRows(db, "SELECT name FROM sqlite_master WHERE name = 't'")
    ).toEqual([]);
    expect(SQLITE_CAPS.transactionalDdl).toBe(true);
  });

  test('adding a nullable column keeps every row and reads NULL for it', () => {
    const db = new Database(':memory:');
    db.run('CREATE TABLE t (id TEXT PRIMARY KEY, body TEXT) STRICT');
    db.run("INSERT INTO t VALUES ('a', 'kept')");
    db.run('ALTER TABLE t ADD COLUMN extra TEXT');
    expect(sqliteRows(db, 'SELECT id, body, extra FROM t')).toEqual([
      { id: 'a', body: 'kept', extra: null },
    ]);
  });

  test('STRICT tables refuse a lossy coercion instead of reinterpreting a value', () => {
    const db = new Database(':memory:');
    db.run('CREATE TABLE t (id TEXT PRIMARY KEY, n INTEGER) STRICT');
    expect(() =>
      db.run("INSERT INTO t VALUES ('a', 'not a number')")
    ).toThrow();
  });

  test('a unique index over existing duplicates cannot be built, which is why uniqueness only arrives with its table', () => {
    const db = new Database(':memory:');
    db.run('CREATE TABLE t (id TEXT PRIMARY KEY, k TEXT) STRICT');
    db.run("INSERT INTO t VALUES ('a', 'same'), ('b', 'same')");
    expect(() => db.run('CREATE UNIQUE INDEX ux ON t (k)')).toThrow();
  });

  test('NULLs are distinct in a unique index, so an application that never writes a new column cannot violate it', () => {
    const db = new Database(':memory:');
    db.run('CREATE TABLE t (id TEXT PRIMARY KEY, k TEXT) STRICT');
    db.run('CREATE UNIQUE INDEX ux ON t (k)');
    db.run("INSERT INTO t (id) VALUES ('a')");
    expect(() => db.run("INSERT INTO t (id) VALUES ('b')")).not.toThrow();
  });

  test('a column added to a STRICT table keeps its declared type', () => {
    const db = new Database(':memory:');
    db.run('CREATE TABLE t (id TEXT PRIMARY KEY) STRICT');
    db.run('ALTER TABLE t ADD COLUMN n INTEGER');
    expect(() => db.run("UPDATE t SET n = 'x'")).not.toThrow();
    db.run("INSERT INTO t (id) VALUES ('a')");
    expect(() => db.run("UPDATE t SET n = 'x' WHERE id = 'a'")).toThrow();
  });
});

describe('capability model: the emulated Postgres engine', () => {
  test('the capability tables disagree exactly where the engines do', () => {
    expect(POSTGRES_CAPS.concurrentIndexes).toBe(true);
    expect(SQLITE_CAPS.concurrentIndexes).toBe(false);
    expect(POSTGRES_CAPS.undeclaredColumns).toBe('reject');
    expect(SQLITE_CAPS.undeclaredColumns).toBe('preserve');
    expect(POSTGRES_CAPS.transactionalDdl && SQLITE_CAPS.transactionalDdl).toBe(
      true
    );
  });

  test('DDL inside a transaction is rolled back with it', async () => {
    const harness = await createMockingbirdPostgresTestClient('engine');
    try {
      const client = harness.sqlClient;
      await expect(
        client.transaction(async (tx) => {
          await tx.run(raw('CREATE TABLE gone (id text primary key)'));
          throw new Error('abort');
        })
      ).rejects.toThrow('abort');
      const rows = await client.query(
        raw<{ table_name: string }>(
          "SELECT table_name FROM information_schema.tables WHERE table_name = 'gone'"
        )
      );
      expect(rows).toEqual([]);
    } finally {
      await harness.close();
    }
  });

  test('an added nullable column keeps rows and reads NULL', async () => {
    const harness = await createMockingbirdPostgresTestClient('engine2');
    try {
      const client = harness.sqlClient;
      await client.run(raw('CREATE TABLE t (id text primary key, body text)'));
      await client.run(raw("INSERT INTO t VALUES ('a', 'kept')"));
      await client.run(raw('ALTER TABLE t ADD COLUMN extra text'));
      expect(
        await client.query(
          raw<{ id: string; extra: string | null }>('SELECT id, extra FROM t')
        )
      ).toEqual([{ id: 'a', extra: null }]);
    } finally {
      await harness.close();
    }
  });
});
