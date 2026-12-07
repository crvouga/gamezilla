import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { sql } from '@pkgs/sql-root-shared-ts/sql';
import {
  createNativeSqliteClient,
  type EncodedSqlParam,
  encodeSqlParam,
  type NativeSqliteExecuteResult,
  type NativeSqlitePlugin,
} from '../src/wall-capacitor-sqlite';

function isEncodedParam(value: unknown): value is EncodedSqlParam {
  return (
    typeof value === 'object' &&
    value !== null &&
    't' in value &&
    typeof value.t === 'string'
  );
}

function decodeParams(
  json: string
): readonly (null | number | string | Uint8Array)[] {
  const parsed: unknown = JSON.parse(json);
  if (!Array.isArray(parsed)) throw new Error('Expected param array');
  return parsed.map((item) => {
    if (!isEncodedParam(item)) throw new Error('Invalid encoded SQL param');
    switch (item.t) {
      case 'n':
        return null;
      case 'i':
      case 'd':
        return item.v;
      case 's':
        return item.v;
      case 'u':
        return new Uint8Array(Buffer.from(item.v, 'base64'));
    }
  });
}

function encodeRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] =
      v instanceof Uint8Array
        ? { __nativeBlob: Buffer.from(v).toString('base64') }
        : v;
  }
  return out;
}

function executeOnDb(
  db: Database,
  statement: string,
  paramsJson: string,
  mode: 'query' | 'run'
): NativeSqliteExecuteResult {
  const params = decodeParams(paramsJson);
  if (mode === 'query') {
    const rawRows = db.query(statement).all(...params);
    const rows = rawRows.map((row) =>
      typeof row === 'object' && row !== null
        ? encodeRow(Object.fromEntries(Object.entries(row)))
        : row
    );
    return { rows };
  }
  if (params.length === 0 && statement.includes(';')) {
    db.exec(statement);
    return { changes: 0, lastInsertRowid: 0 };
  }
  const res = db.query(statement).run(...params);
  return { changes: res.changes, lastInsertRowid: Number(res.lastInsertRowid) };
}

function createFakeNativePlugin(): NativeSqlitePlugin {
  const dbs = new Map<string, Database>();
  const openDb = (dbName: string): Database => {
    const existing = dbs.get(dbName);
    if (existing !== undefined) return existing;
    const db = new Database(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    dbs.set(dbName, db);
    return db;
  };
  return {
    async open({ dbName }) {
      openDb(dbName);
      return { ok: true };
    },
    async close({ dbName }) {
      dbs.get(dbName)?.close();
      dbs.delete(dbName);
      return { ok: true };
    },
    async reset({ dbName }) {
      dbs.get(dbName)?.close();
      dbs.delete(dbName);
      openDb(dbName);
      return { ok: true };
    },
    async execute({ dbName, sql: statement, paramsJson, mode }) {
      const db = dbs.get(dbName);
      if (db === undefined) throw new Error(`Database not open: ${dbName}`);
      return executeOnDb(db, statement, paramsJson, mode);
    },
  };
}

async function insertNestedNote(nested: SqlClient): Promise<void> {
  await nested.run(sql`INSERT INTO notes (body) VALUES (${'nested'})`);
}

test('encodes all SQLite value types deterministically', () => {
  expect(encodeSqlParam(null)).toEqual({ t: 'n' });
  expect(encodeSqlParam(undefined)).toEqual({ t: 'n' });
  expect(encodeSqlParam(true)).toEqual({ t: 'i', v: 1 });
  expect(encodeSqlParam(false)).toEqual({ t: 'i', v: 0 });
  expect(encodeSqlParam(42)).toEqual({ t: 'i', v: 42 });
  expect(encodeSqlParam(3.25)).toEqual({ t: 'd', v: 3.25 });
  expect(encodeSqlParam(Number.NaN)).toEqual({ t: 'n' });
  expect(encodeSqlParam('hello')).toEqual({ t: 's', v: 'hello' });
  expect(encodeSqlParam(new Uint8Array([1, 2, 3]))).toEqual({
    t: 'u',
    v: 'AQID',
  });
});

test('runs DDL, parameterized inserts, queries, blobs, prepared statements, and reset', async () => {
  const client = createNativeSqliteClient(
    'local-test',
    createFakeNativePlugin()
  );
  await client.connect();
  await client.run(
    sql`CREATE TABLE items (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, score REAL, active INTEGER, payload BLOB)`
  );
  const blob = new Uint8Array([0, 127, 255, 42]);
  const inserted = await client.run(
    sql`INSERT INTO items (name, score, active, payload) VALUES (${'alpha'}, ${1.5}, ${true}, ${blob})`
  );
  expect(inserted.changes).toBe(1);
  expect(inserted.lastInsertRowid).toBe(1);

  const rows = await client.query<{
    id: number;
    name: string;
    score: number;
    active: number;
    payload: Uint8Array;
  }>(sql`SELECT id, name, score, active, payload FROM items WHERE id = ${1}`);
  expect(rows).toHaveLength(1);
  expect(rows[0]?.name).toBe('alpha');
  expect(rows[0]?.score).toBe(1.5);
  expect(rows[0]?.active).toBe(1);
  expect(Array.from(rows[0]?.payload ?? [])).toEqual([0, 127, 255, 42]);

  const prepared = client.prepare<{ name: string }>(
    sql`SELECT name FROM items WHERE active = ${0}`
  );
  expect(await prepared.query([1])).toEqual([{ name: 'alpha' }]);
  expect(await prepared.query([0])).toEqual([]);

  await client.resetDatabase();
  const tables = await client.query<{ name: string }>(
    sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'items'`
  );
  expect(tables).toEqual([]);
  await client.disconnect();
});

test('serializes concurrent queries around transactions and rolls back on failure', async () => {
  const client = createNativeSqliteClient('tx-test', createFakeNativePlugin());
  await client.connect();
  await client.run(sql`CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)`);
  const order: string[] = [];
  const txPromise = client.transaction(async (tx) => {
    order.push('tx:start');
    await tx.run(sql`INSERT INTO notes (body) VALUES (${'committed'})`);
    await Promise.resolve();
    await tx.transaction(insertNestedNote);
    order.push('tx:end');
  });
  const readPromise = client
    .query<{ body: string }>(sql`SELECT body FROM notes ORDER BY id`)
    .then((rows) => {
      order.push(`read:${rows.length}`);
      return rows;
    });

  const [, rows] = await Promise.all([txPromise, readPromise]);
  expect(order).toEqual(['tx:start', 'tx:end', 'read:2']);
  expect(rows.map((r) => r.body)).toEqual(['committed', 'nested']);

  await expect(
    client.transaction(async (tx) => {
      await tx.run(sql`INSERT INTO notes (body) VALUES (${'rolled-back'})`);
      throw new Error('boom');
    })
  ).rejects.toThrow('boom');

  const afterRollback = await client.query<{ body: string }>(
    sql`SELECT body FROM notes ORDER BY id`
  );
  expect(afterRollback.map((r) => r.body)).toEqual(['committed', 'nested']);
  await client.disconnect();
});
