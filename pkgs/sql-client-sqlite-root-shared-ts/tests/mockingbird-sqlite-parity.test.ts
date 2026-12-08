import { expect, test } from 'bun:test';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql, { raw, type Sql } from '@pkgs/sql-root-shared-ts/sql';

function bindQuery(value: unknown): Sql<Record<string, unknown>> {
  const base = sql<Record<string, unknown>>`SELECT ${0} AS v`;
  Object.defineProperty(base, 'values', { value: [value], enumerable: true });
  return base;
}

test('Mockingbird SQLite preserves SQLite NULL-safe IS [NOT] TRUE / FALSE semantics', async () => {
  const client = SqlClientImplMockingbirdSqlite.open();
  await client.connect();
  try {
    await client.run(raw('CREATE TABLE flags (id INT, v INT)'));
    await client.run(
      raw('INSERT INTO flags (id, v) VALUES (1, 1), (2, 2), (3, 0), (4, NULL)')
    );
    const isTrue = await client.query(
      raw<{ id: number }>('SELECT id FROM flags WHERE v IS TRUE ORDER BY id')
    );
    const isNotTrue = await client.query(
      raw<{ id: number }>(
        'SELECT id FROM flags WHERE v IS NOT TRUE ORDER BY id'
      )
    );
    const isFalse = await client.query(
      raw<{ id: number }>('SELECT id FROM flags WHERE v IS FALSE ORDER BY id')
    );
    const isNotFalse = await client.query(
      raw<{ id: number }>(
        'SELECT id FROM flags WHERE v IS NOT FALSE ORDER BY id'
      )
    );
    expect(isTrue.map((r) => r.id)).toEqual([1, 2]);
    expect(isNotTrue.map((r) => r.id)).toEqual([3, 4]);
    expect(isFalse.map((r) => r.id)).toEqual([3]);
    expect(isNotFalse.map((r) => r.id)).toEqual([1, 2, 4]);
  } finally {
    await client.disconnect();
  }
});

test('Mockingbird SQLite rejects bigint and ArrayBuffer bind values like web oo1 SQLite', async () => {
  const client = SqlClientImplMockingbirdSqlite.open();
  await client.connect();
  try {
    await expect(client.query(bindQuery(BigInt(7)))).rejects.toThrow();
    await expect(client.query(bindQuery(new ArrayBuffer(4)))).rejects.toThrow();
  } finally {
    await client.disconnect();
  }
});

async function insertAndCountNested(
  client: SqlClientImplMockingbirdSqlite
): Promise<number> {
  return client.transaction(async (outer) => {
    await outer.run(sql`INSERT INTO items (id) VALUES (${1})`);
    return outer.transaction(async (inner) => {
      await inner.run(sql`INSERT INTO items (id) VALUES (${2})`);
      const rows = await inner.query(
        raw<{ n: number }>('SELECT COUNT(*) AS n FROM items')
      );
      return rows[0]?.n ?? 0;
    });
  });
}

test('Mockingbird SQLite supports nested transaction pass-through without throwing', async () => {
  const client = SqlClientImplMockingbirdSqlite.open();
  await client.connect();
  try {
    await client.run(raw('CREATE TABLE items (id INT)'));
    expect(await insertAndCountNested(client)).toBe(2);
  } finally {
    await client.disconnect();
  }
});
