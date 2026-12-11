import { afterAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { postgres } from '@pkgs/db-schema-postgres-shared-ts/driver';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import type { Schema } from '@pkgs/db-schema-root-shared-ts/types';
import { freePostgresPort } from '@pkgs/postgres-mockingbird-server-ts/free-port';
import { startMockingbirdPostgres } from '@pkgs/postgres-mockingbird-server-ts/start';
import { openPgClient } from '@pkgs/sql-client-postgres-server-ts/connect';
import type { PostgresSqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import sql from '@pkgs/sql-root-shared-ts/sql';

const pg = await startMockingbirdPostgres({
  port: await freePostgresPort(),
  dataDir: join(tmpdir(), `pg-schema-race-${randomUUID()}`),
});
const opened: PostgresSqlClient[] = [];

afterAll(async () => {
  for (const client of opened) await client.disconnect();
  await pg.stop();
});

async function connect(schema: string): Promise<PostgresSqlClient> {
  const result = await openPgClient({
    connectionString: pg.url,
    dbScope: createPostgresDbScope(schema),
    ensureSchema: true,
  });
  opened.push(result.sqlClient);
  return result.sqlClient;
}

function notes(columns: Parameters<typeof defineTable>[0]['columns']): Schema {
  return registerTables([
    defineTable({ domain: 'notes', name: 'notes', columns }),
  ]);
}

const V1 = notes({ title: 'text' });
const V2 = notes({
  title: 'text',
  pinned: { type: 'boolean', backfill: { sql: 'FALSE' } },
});
const V3 = notes({
  title: 'text',
  pinned: { type: 'boolean', backfill: { sql: 'FALSE' } },
  body: 'text',
});

async function seeded(): Promise<{ schema: string; first: PostgresSqlClient }> {
  const schema = `race_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const first = await connect(schema);
  await postgres(V1, first).reconcile();
  await first.run(
    sql`INSERT INTO notes (id, title) VALUES ('n1', 'a'), ('n2', 'b')`
  );
  return { schema, first };
}

async function columnsOf(client: PostgresSqlClient): Promise<string[]> {
  const rows = await client.query<{ column_name: string }>(
    sql`SELECT column_name FROM information_schema.columns WHERE table_schema = ${client.dbScope.schema} AND table_name = 'notes' ORDER BY column_name`
  );
  return rows.map((r) => r.column_name);
}

async function sameVersionRace(): Promise<void> {
  const { schema, first } = await seeded();
  const racers = [
    first,
    ...(await Promise.all([1, 2, 3].map(() => connect(schema)))),
  ];
  const outcomes = await Promise.allSettled(
    racers.map((client) => postgres(V2, client).reconcile())
  );
  expect(outcomes.filter((o) => o.status === 'rejected')).toEqual([]);
  expect(await columnsOf(first)).toContain('pinned');
  const rows = await first.query<{ id: string; pinned: boolean }>(
    sql`SELECT id, pinned FROM notes ORDER BY id`
  );
  expect(rows).toEqual([
    { id: 'n1', pinned: false },
    { id: 'n2', pinned: false },
  ]);
}

async function mixedVersionRace(): Promise<void> {
  const { schema, first } = await seeded();
  const older = await connect(schema);
  const [newer, old] = await Promise.allSettled([
    postgres(V3, first).reconcile(),
    postgres(V2, older).reconcile(),
  ]);
  expect(newer.status).toBe('fulfilled');
  if (old.status === 'rejected') {
    expect(String(old.reason)).toMatch(/drift/);
  }
  expect(await columnsOf(first)).toEqual([
    'body',
    'created_at',
    'deleted_at',
    'id',
    'pinned',
    'title',
    'updated_at',
  ]);
  await postgres(V3, first).reconcile();
  expect(await columnsOf(first)).toHaveLength(7);
}

describe('reconcilers racing on separate connections to one server', () => {
  test(
    'four reconcilers of the same build serialize and apply the change once',
    sameVersionRace,
    60_000
  );

  test(
    'an older build racing a newer one never undoes or blocks it',
    mixedVersionRace,
    60_000
  );
});
