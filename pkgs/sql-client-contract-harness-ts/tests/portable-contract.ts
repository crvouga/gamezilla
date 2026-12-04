import { afterEach, beforeEach, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import type { TableDef } from '@pkgs/db-schema-root-shared-ts/define-table';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { raw } from '@pkgs/sql-root-shared-ts/sql';
import {
  disconnectQuietly,
  harnessLogger,
  isPostgresSqlClient,
} from './harness-helpers';
import { assertWireSafeRows, assertWireSafeRunResult } from './wire-safety';

export type PortableClientFactory = () => SqlClient | Promise<SqlClient>;

export type PortableContractOpts = {
  readonly dialect: 'sqlite' | 'postgres';
  readonly name: string;
  readonly shared?: boolean;
};

async function applySchema(
  client: SqlClient,
  tables: readonly TableDef[],
  dialect: PortableContractOpts['dialect']
): Promise<void> {
  const schema = registerTables(tables);
  if (dialect === 'postgres') {
    const dbScope = isPostgresSqlClient(client)
      ? client.dbScope
      : createPostgresDbScope('public');
    await reconcilePostgresSchema(client, schema, dbScope, {
      skipAdvisoryLock: true,
    });
    return;
  }
  await reconcileSqliteSchema(client, schema);
}

async function dropFixtureTable(
  client: SqlClient,
  table: string
): Promise<void> {
  try {
    await client.run(raw(`DROP TABLE IF EXISTS ${table}`));
  } catch (error: unknown) {
    harnessLogger.warn(`portable contract: could not drop ${table}`, {
      error: String(error),
    });
  }
}

function registerInt8WireSafetyTest(
  client: () => SqlClient,
  table: string,
  opts: PortableContractOpts
): void {
  test('int8 / INTEGER select + COUNT are JSON-safe numbers', async () => {
    await applySchema(
      client(),
      [
        defineTable({
          domain: 'portable',
          name: table,
          columns: { n: 'integer' },
        }),
      ],
      opts.dialect
    );
    const inserted = await client().run(
      raw(`INSERT INTO ${table} (id, n) VALUES ('a', 42)`)
    );
    assertWireSafeRunResult(inserted, `${opts.name}:insert`);

    const rows = await client().query<{ n: number }>(
      raw(`SELECT n FROM ${table}`)
    );
    assertWireSafeRows(rows, `${opts.name}:select`);
    expect(rows[0]?.n).toBe(42);
    expect(typeof rows[0]?.n).toBe('number');
    expect(() => JSON.stringify(rows)).not.toThrow();
    expect(Math.max(0, present(rows[0], 'rows[0]').n)).toBe(42);

    const counts = await client().query<{ n: number | string }>(
      raw(`SELECT COUNT(*) AS n FROM ${table}`)
    );
    assertWireSafeRows(counts, `${opts.name}:count`);
    expect(Number(counts[0]?.n)).toBe(1);
    expect(typeof counts[0]?.n).not.toBe('bigint');
  });
}

function registerSoftDeleteTest(
  client: () => SqlClient,
  table: string,
  opts: PortableContractOpts
): void {
  test('soft-delete IS NULL filter', async () => {
    await applySchema(
      client(),
      [
        defineTable({
          domain: 'portable',
          name: table,
          columns: { body: 'text' },
        }),
      ],
      opts.dialect
    );
    await client().run(
      raw(
        `INSERT INTO ${table} (id, body, deleted_at) VALUES ('n1', 'hello', NULL)`
      )
    );
    const live = await client().query<{ id: string; body: string }>(
      raw(`SELECT id, body FROM ${table} WHERE deleted_at IS NULL ORDER BY id`)
    );
    assertWireSafeRows(live, `${opts.name}:soft-delete-live`);
    expect(live).toEqual([{ id: 'n1', body: 'hello' }]);

    await client().run(
      raw(
        `UPDATE ${table} SET deleted_at = '2020-06-01T00:00:00.000Z' WHERE id = 'n1'`
      )
    );
    const after = await client().query<{ id: string }>(
      raw(`SELECT id FROM ${table} WHERE deleted_at IS NULL`)
    );
    assertWireSafeRows(after, `${opts.name}:soft-delete-after`);
    expect(after).toEqual([]);
  });
}

function registerPostgresInt8CastTest(
  client: () => SqlClient,
  opts: PortableContractOpts
): void {
  test('::int8 cast returns number', async () => {
    const rows = await client().query<{ n: number }>(
      raw(`SELECT 42::int8 AS n`)
    );
    assertWireSafeRows(rows, `${opts.name}:int8-cast`);
    expect(rows[0]?.n).toBe(42);
    expect(typeof rows[0]?.n).toBe('number');
  });
}

export function runPortableContractTests(
  factory: PortableClientFactory,
  opts: PortableContractOpts
): void {
  let client: SqlClient;
  const table = `portable_${opts.name.replace(/[^a-z0-9]/gi, '_')}`;

  beforeEach(async () => {
    client = await Promise.resolve(factory());
    await client.connect();
  });

  afterEach(async () => {
    await dropFixtureTable(client, table);
    if (opts.shared === true) return;
    await disconnectQuietly(client, `portable contract ${opts.name}`);
  });

  registerInt8WireSafetyTest(() => client, table, opts);
  registerSoftDeleteTest(() => client, table, opts);
  if (opts.dialect === 'postgres') {
    registerPostgresInt8CastTest(() => client, opts);
  }
}
