import { Database } from 'bun:sqlite';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { installPostgresSqliteCompat } from '@pkgs/postgres-sqlite-compat-shared-ts/install';
import { SqlClientImplMockingbirdPostgres } from '@pkgs/sql-client-postgres-server-ts/impl-mockingbird-postgres';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';

type Backend = {
  readonly name: string;
  readonly client: SqlClient;
  readonly close: () => Promise<void>;
};

async function openSqlite(): Promise<Backend> {
  const db = new Database(':memory:');
  const client = new SqlClientImplBunSqlite(db);
  return {
    name: 'sqlite',
    client,
    close: async () => {
      db.close(false);
    },
  };
}

async function openPostgresCompat(): Promise<Backend> {
  const client = SqlClientImplMockingbirdPostgres.open({
    seed: 1,
    dbScope: createPostgresDbScope('public'),
  });
  await client.connect();
  return {
    name: 'mockingbird-postgres+compat',
    client,
    close: () => client.disconnect(),
  };
}

const SAMPLE = '{"a":2,"c":[4,5,{"f":7}],"s":"xyz","n":null}';

describe('postgres-sqlite-compat JSON1 goldens', () => {
  const backends: Backend[] = [];

  beforeAll(async () => {
    backends.push(await openSqlite(), await openPostgresCompat());
  });

  afterAll(async () => {
    for (const b of backends) {
      await b.close();
    }
  });

  registerJsonExtractTests(backends);
  registerJsonFunctionTests(backends);
  registerJsonEachTests(backends);
  registerInstallTests(backends);
});

function registerJsonExtractTests(backends: Backend[]): void {
  test('json_extract single path', async () => {
    for (const b of backends) {
      const rows = await b.client.query(
        sql<{ v: string | number | null }>`
          SELECT json_extract(${SAMPLE}, ${'$.c[2].f'}) AS v`
      );
      expect(String(rows[0]?.v), b.name).toBe('7');
    }
  });

  test('json_extract missing path is null', async () => {
    for (const b of backends) {
      const rows = await b.client.query(
        sql<{ v: string | null }>`
          SELECT json_extract(${SAMPLE}, ${'$.missing'}) AS v`
      );
      expect(rows[0]?.v ?? null, b.name).toBeNull();
    }
  });

  test('json_extract string atom', async () => {
    for (const b of backends) {
      const rows = await b.client.query(
        sql<{ v: string | null }>`
          SELECT json_extract(${SAMPLE}, ${'$.s'}) AS v`
      );
      expect(rows[0]?.v, b.name).toBe('xyz');
    }
  });
}

function registerJsonFunctionTests(backends: Backend[]): void {
  test('json_array_length', async () => {
    for (const b of backends) {
      const rows = await b.client.query(
        sql<{ v: number | null }>`
          SELECT json_array_length(${SAMPLE}, ${'$.c'}) AS v`
      );
      expect(Number(rows[0]?.v), b.name).toBe(3);
    }
  });

  test('json_valid', async () => {
    for (const b of backends) {
      if (b.name.startsWith('mockingbird-postgres')) continue;
      const ok = await b.client.query(
        sql<{ v: number | boolean }>`
          SELECT json_valid(${'{"a":1}'}) AS v`
      );
      const bad = await b.client.query(
        sql<{ v: number | boolean }>`
          SELECT json_valid(${'{'}) AS v`
      );
      expect(Boolean(ok[0]?.v), b.name).toBe(true);
      expect(Boolean(bad[0]?.v), b.name).toBe(false);
    }
  });

  test('json_type', async () => {
    for (const b of backends) {
      const rows = await b.client.query(
        sql<{ v: string | null }>`
          SELECT json_type(${SAMPLE}, ${'$.c'}) AS v`
      );
      expect(rows[0]?.v, b.name).toBe('array');
    }
  });
}

function registerJsonEachTests(backends: Backend[]): void {
  test('json_each over object', async () => {
    for (const b of backends) {
      if (b.name.startsWith('mockingbird-postgres')) continue;
      const rows = await b.client.query(
        sql<{ key: string | number; atom: string | number | null }>`
          SELECT key, atom FROM json_each(${'{"x":1,"y":"z"}'})
          ORDER BY key`
      );
      expect(
        rows.map((r) => [
          String(r.key),
          r.atom === null ? null : String(r.atom),
        ]),
        b.name
      ).toEqual([
        ['x', '1'],
        ['y', 'z'],
      ]);
    }
  });

  test('json_each over array', async () => {
    for (const b of backends) {
      if (b.name.startsWith('mockingbird-postgres')) continue;
      const rows = await b.client.query(
        sql<{ key: string | number; atom: string | number | null }>`
          SELECT key, atom FROM json_each(${'[10,20]'})
          ORDER BY key`
      );
      expect(
        rows.map((r) => [
          String(r.key),
          r.atom === null ? null : String(r.atom),
        ]),
        b.name
      ).toEqual([
        ['0', '10'],
        ['1', '20'],
      ]);
    }
  });
}

function registerInstallTests(backends: Backend[]): void {
  test('install is idempotent', async () => {
    const pg = backends.find((b) => b.name === 'mockingbird-postgres+compat');
    expect(pg).toBeDefined();
    assertDefined(pg);
    await installPostgresSqliteCompat({ sqlClient: pg.client });
    const rows = await pg.client.query(
      sql<{ v: string | null }>`
        SELECT json_extract(${'{"k":9}'}, ${'$.k'}) AS v`
    );
    expect(rows[0]?.v).toBe('9');
  });

  test('install no-ops on sqlite', async () => {
    const sqlite = backends.find((b) => b.name === 'sqlite');
    expect(sqlite).toBeDefined();
    assertDefined(sqlite);
    await installPostgresSqliteCompat({ sqlClient: sqlite.client });
    const rows = await sqlite.client.query(
      sql<{ v: string | number | null }>`
        SELECT json_extract(${'{"k":9}'}, ${'$.k'}) AS v`
    );
    expect(String(rows[0]?.v)).toBe('9');
  });
}

function assertDefined<T>(v: T | undefined): asserts v is T {
  if (v === undefined) throw new Error('expected defined');
}
