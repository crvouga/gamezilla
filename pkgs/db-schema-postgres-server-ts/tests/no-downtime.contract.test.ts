import { describe, expect, test } from 'bun:test';
import { createMockingbirdPostgresTestClient } from '@pkgs/db-schema-postgres-server-ts/mockingbird-postgres-test-client';
import { postgres } from '@pkgs/db-schema-postgres-shared-ts/driver';
import { MAX_LOCKED_REWRITE_ROWS } from '@pkgs/db-schema-postgres-shared-ts/lock-budget';
import { TABLE_PHASE_LOCK_ATTEMPTS } from '@pkgs/db-schema-postgres-shared-ts/locked-table-phase';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { createRecordingPostgresClient } from '@pkgs/db-schema-root-shared-ts/fake-sql-client';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import type { Schema } from '@pkgs/db-schema-root-shared-ts/types';
import type {
  PostgresSqlClient,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';

const CHUNK = 1000;

function entries(columns: Parameters<typeof defineTable>[0]['columns']) {
  return registerTables([
    defineTable({ domain: 'entries', name: 'entries', columns }),
  ]);
}

async function insertRows(client: PostgresSqlClient, count: number) {
  const chunks = Math.ceil(count / CHUNK);
  for (let chunk = 0; chunk < chunks; chunk++) {
    const start = chunk * CHUNK;
    const tuples = [];
    for (let i = start; i < Math.min(start + CHUNK, count); i++) {
      tuples.push(sql`(${`r${String(i).padStart(6, '0')}`}, ${`label-${i}`})`);
    }
    await client.run(
      sql`INSERT INTO entries (id, label) VALUES ${join(tuples, ', ')}`
    );
  }
}

async function withEntries(
  name: string,
  rows: number,
  body: (client: PostgresSqlClient) => Promise<void>
): Promise<void> {
  const harness = await createMockingbirdPostgresTestClient(name);
  try {
    await postgres(entries({ label: 'text' }), harness.sqlClient, {
      skipAdvisoryLock: true,
    }).reconcile();
    await insertRows(harness.sqlClient, rows);
    await body(harness.sqlClient);
  } finally {
    await harness.close();
  }
}

function lockTimeout(): Error {
  return Object.assign(new Error('canceling statement due to lock timeout'), {
    code: '55P03',
  });
}

function failingFirst(
  client: PostgresSqlClient,
  failures: number
): PostgresSqlClient & { readonly attempts: () => number } {
  let attempts = 0;
  return {
    ...client,
    attempts: () => attempts,
    transaction: <T>(fn: (tx: SqlClient) => Promise<T>) => {
      attempts += 1;
      if (attempts <= failures) return Promise.reject(lockTimeout());
      return client.transaction(fn);
    },
  };
}

function reconcile(schema: Schema, client: PostgresSqlClient) {
  return postgres(schema, client, { skipAdvisoryLock: true }).reconcile();
}

function isUpdate(call: { readonly sql: string }): boolean {
  return /^UPDATE\b/i.test(call.sql);
}

async function constantBackfillIsInstant(
  client: PostgresSqlClient
): Promise<void> {
  const recording = createRecordingPostgresClient(client.dbScope, client);
  await postgres(
    entries({
      label: 'text',
      archived: { type: 'boolean', backfill: { sql: 'FALSE' } },
    }),
    recording,
    { skipAdvisoryLock: true, alreadyInTransaction: true }
  ).reconcile();
  expect(recording.calls.filter(isUpdate)).toEqual([]);
  await client.run(sql`INSERT INTO entries (id, label) VALUES ('new', 'n')`);
  const rows = await client.query<{ id: string; archived: boolean | null }>(
    sql`SELECT id, archived FROM entries ORDER BY id`
  );
  expect(rows).toEqual([
    { id: 'new', archived: null },
    { id: 'r000000', archived: false },
    { id: 'r000001', archived: false },
    { id: 'r000002', archived: false },
  ]);
}

const COPIED_LABEL = entries({
  label: 'text',
  label_copy: { type: 'text', backfill: { from: 'label' } },
});

async function oversizedRewriteIsRefused(
  client: PostgresSqlClient
): Promise<void> {
  await expect(reconcile(COPIED_LABEL, client)).rejects.toThrow(
    /rewrites every row under an exclusive lock/
  );
  const columns = await client.query<{ column_name: string }>(
    sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'entries' AND column_name = 'label_copy'`
  );
  expect(columns).toEqual([]);
}

async function smallRewriteRuns(client: PostgresSqlClient): Promise<void> {
  await reconcile(COPIED_LABEL, client);
  const stale = await client.query<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM entries WHERE label_copy IS DISTINCT FROM label`
  );
  expect(stale).toEqual([{ n: 0 }]);
}

const WITH_NOTE = entries({ label: 'text', note: 'text' });

async function lockTimeoutRetries(client: PostgresSqlClient): Promise<void> {
  const flaky = failingFirst(client, 2);
  await reconcile(WITH_NOTE, flaky);
  expect(flaky.attempts()).toBe(3);
}

async function stuckLockGivesUp(client: PostgresSqlClient): Promise<void> {
  const stuck = failingFirst(client, Number.MAX_SAFE_INTEGER);
  await expect(reconcile(WITH_NOTE, stuck)).rejects.toThrow(
    /gave up after \d+ lock timeouts/
  );
  expect(stuck.attempts()).toBe(TABLE_PHASE_LOCK_ATTEMPTS);
}

describe('schema changes take no table-sized lock', () => {
  test('a constant backfill fills existing rows without rewriting them and leaves no default behind', () =>
    withEntries('nd_constant', 3, constantBackfillIsInstant));

  test(
    'a computed backfill on a table above the lock budget is refused before any change',
    () =>
      withEntries(
        'nd_refuse',
        MAX_LOCKED_REWRITE_ROWS + 1,
        oversizedRewriteIsRefused
      ),
    120_000
  );

  test('a computed backfill within the lock budget still runs', () =>
    withEntries('nd_small', 20, smallRewriteRuns));
});

describe('a held table lock never stalls the application', () => {
  test('a lock timeout retries the table phase and then succeeds', () =>
    withEntries('nd_retry', 1, lockTimeoutRetries));

  test('a lock that is never released gives up with a clear error instead of waiting', () =>
    withEntries('nd_giveup', 1, stuckLockGivesUp));
});
