import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createMockingbirdPostgresTestClient } from '@pkgs/db-schema-postgres-server-ts/mockingbird-postgres-test-client';
import { readPostgresCatalog } from '@pkgs/db-schema-postgres-shared-ts/catalog';
import { postgres } from '@pkgs/db-schema-postgres-shared-ts/driver';
import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { defineSchema } from '@pkgs/db-schema-root-shared-ts/define-schema';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import {
  createRecordingSqlClient,
  type RecordingSqlClient,
} from '@pkgs/db-schema-root-shared-ts/fake-sql-client';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import type {
  PostgresSqlClient,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

// Wraps every statement of a Postgres client, and of each transaction it
// opens, so the recording captures the full DDL and DML trail.
function createRecordingProxy(
  sqlClient: PostgresSqlClient,
  recording: RecordingSqlClient
): PostgresSqlClient {
  return {
    dbScope: sqlClient.dbScope,
    connect: () => sqlClient.connect(),
    disconnect: () => sqlClient.disconnect(),
    query: async (q) => {
      recording.calls.push({ kind: 'query', sql: q.sql, values: q.values });
      return sqlClient.query(q);
    },
    run: async (q) => {
      recording.calls.push({ kind: 'run', sql: q.sql, values: q.values });
      return sqlClient.run(q);
    },
    transaction: (fn) =>
      sqlClient.transaction(async (tx) => {
        const wrapped: SqlClient = {
          ...tx,
          run: async (q) => {
            recording.calls.push({
              kind: 'run',
              sql: q.sql,
              values: q.values,
            });
            return tx.run(q);
          },
          query: async (q) => {
            recording.calls.push({
              kind: 'query',
              sql: q.sql,
              values: q.values,
            });
            return tx.query(q);
          },
        };
        return fn(wrapped);
      }),
    prepare: (q) => sqlClient.prepare(q),
  };
}

async function secondReconcileIsNoop(sqlClient: PostgresSqlClient) {
  const schema = defineSchema({
    tables: {
      notes: { body: 'text', title: 'text' },
    },
    indexes: [['notes', 'title']],
  });

  await postgres(schema, sqlClient).reconcile();

  const recording = createRecordingSqlClient(sqlClient);
  const proxy = createRecordingProxy(sqlClient, recording);

  await postgres(schema, proxy).reconcile();
  const ddlRuns = recording.calls.filter(
    (c) =>
      c.kind === 'run' &&
      !/pg_advisory_/i.test(c.sql) &&
      !/CREATE SCHEMA/i.test(c.sql)
  );
  expect(
    ddlRuns.filter((c) =>
      /CREATE TABLE|ALTER TABLE|CREATE INDEX|DROP INDEX/i.test(c.sql)
    ).length
  ).toBe(0);
}

async function accretesColumn(sqlClient: PostgresSqlClient) {
  const v1 = defineSchema({
    tables: { items: { label: 'text' } },
  });
  await postgres(v1, sqlClient).reconcile();

  const v2 = defineSchema({
    tables: { items: { label: 'text', detail: 'text' } },
  });
  await postgres(v2, sqlClient).reconcile();

  const catalog = await readPostgresCatalog(sqlClient, v2._declared);
  expect(
    catalog.tables.get('items')?.columns.some((c) => c.name === 'detail')
  ).toBe(true);
}

async function undeclaredTableIsLeftAlone(sqlClient: PostgresSqlClient) {
  await reconcilePostgresSchema(
    sqlClient,
    registerTables([
      defineTable({
        domain: 'ghost',
        name: 'ghost_billing',
        columns: {},
      }),
    ]),
    sqlClient.dbScope
  );
  const schema = defineSchema({
    tables: { widgets: { name: 'text' } },
  });
  await postgres(schema, sqlClient).reconcile();

  const stillThere = await sqlClient.query<{ table_name: string }>(sql`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = ${sqlClient.dbScope.schema}
      AND table_name = 'ghost_billing'
  `);
  expect(stillThere.length).toBe(1);
}

async function mismatchedCollisionIsDrift(sqlClient: PostgresSqlClient) {
  await reconcilePostgresSchema(
    sqlClient,
    registerTables([
      defineTable({
        domain: 'clash',
        name: 'clash',
        columns: { weird: 'integer' },
      }),
    ]),
    sqlClient.dbScope
  );
  const before = await sqlClient.query<{ column_name: string }>(sql`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = ${sqlClient.dbScope.schema}
      AND table_name = 'clash'
    ORDER BY column_name
  `);

  const schema = defineSchema({
    tables: { clash: { weird: 'text' } },
  });
  await expect(postgres(schema, sqlClient).reconcile()).rejects.toThrow(
    /drift/
  );

  const after = await sqlClient.query<{ column_name: string }>(sql`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = ${sqlClient.dbScope.schema}
      AND table_name = 'clash'
    ORDER BY column_name
  `);
  expect(after).toEqual(before);
}

async function honorsDbScopeSchema(sqlClient: PostgresSqlClient) {
  expect(sqlClient.dbScope.schema).toBe('app_schema');
  const schema = defineSchema({
    tables: { scoped_t: { x: 'text' } },
  });
  await postgres(schema, sqlClient).reconcile();
  const rows = await sqlClient.query<{ table_schema: string }>(sql`
    SELECT table_schema FROM information_schema.tables
    WHERE table_name = 'scoped_t'
  `);
  expect(rows[0]?.table_schema).toBe('app_schema');
}

async function concurrentReconcileSerializes(sqlClient: PostgresSqlClient) {
  const schema = defineSchema({
    tables: { concurrent_t: { v: 'text' } },
  });
  await Promise.all([
    postgres(schema, sqlClient).reconcile(),
    postgres(schema, sqlClient).reconcile(),
  ]);
  const catalog = await readPostgresCatalog(sqlClient, schema._declared);
  expect(catalog.tables.has('concurrent_t')).toBe(true);
}

describe('postgres reconcile integration', () => {
  let sqlClient: PostgresSqlClient;
  let close: () => Promise<void>;

  beforeAll(async () => {
    const harness = await createMockingbirdPostgresTestClient('app_schema');
    sqlClient = harness.sqlClient;
    close = harness.close;
  });

  afterAll(async () => {
    await close?.();
  });

  test('empty then reconcile twice is noop on second run', () =>
    secondReconcileIsNoop(sqlClient));

  test('accrete a column', () => accretesColumn(sqlClient));

  test('undeclared table blindness', () =>
    undeclaredTableIsLeftAlone(sqlClient));

  test('collision with mismatched shape is drift and leaves catalog unchanged', () =>
    mismatchedCollisionIsDrift(sqlClient));

  test('honors dbScope.schema', () => honorsDbScopeSchema(sqlClient));

  test('concurrent reconcile serializes via advisory lock', () =>
    concurrentReconcileSerializes(sqlClient));
});
