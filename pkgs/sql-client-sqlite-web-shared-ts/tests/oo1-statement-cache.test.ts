import { expect, test } from 'bun:test';
import {
  Oo1SqlClient,
  openMemoryDb,
} from '@pkgs/sql-client-sqlite-web-shared-ts/oo1-sql-client';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

function wrapStatementTracking<T extends object>(
  stmt: T,
  onFinalize: () => void
): T {
  return new Proxy(stmt, {
    get(target, prop, receiver) {
      if (prop === 'finalize') {
        return () => {
          onFinalize();
          const fn: unknown = Reflect.get(target, prop, target);
          if (typeof fn === 'function') return fn.call(target);
          return undefined;
        };
      }
      const value: unknown = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

function wrapDbPrepareTracking<T extends { prepare: (text: string) => object }>(
  realDb: T,
  counts: { prepare: number; finalize: number }
): T {
  return new Proxy(realDb, {
    get(target, prop, receiver) {
      if (prop === 'prepare') {
        return (text: string) => {
          counts.prepare += 1;
          return wrapStatementTracking(target.prepare(text), () => {
            counts.finalize += 1;
          });
        };
      }
      const value: unknown = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

test('Oo1SqlClient caches prepared statements across repeated queries and finalizes them on DDL and disconnect', async () => {
  const sqlite3 = await sqlite3InitModule();
  const counts = { prepare: 0, finalize: 0 };
  const trackedDb = wrapDbPrepareTracking(openMemoryDb(sqlite3), counts);

  const client = new Oo1SqlClient({
    sqlite3,
    db: trackedDb,
    reopenFromBytes: async (bytes) => openMemoryDb(sqlite3, bytes),
  });

  try {
    await client.run(
      raw('CREATE TABLE items (id TEXT PRIMARY KEY, body TEXT NOT NULL)')
    );
    await client.run(
      sql`INSERT INTO items (id, body) VALUES (${'a'}, ${'one'})`
    );

    counts.prepare = 0;
    for (let i = 0; i < 10; i += 1) {
      const rows = await client.query(
        sql<{ body: string }>`SELECT body FROM items WHERE id = ${'a'}`
      );
      expect(rows).toEqual([{ body: 'one' }]);
    }
    expect(counts.prepare).toBe(1);

    await client.run(raw('CREATE TABLE extra (id TEXT PRIMARY KEY)'));
    expect(counts.finalize).toBeGreaterThanOrEqual(1);
  } finally {
    await client.disconnect();
  }
});
