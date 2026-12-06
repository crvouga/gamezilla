import { expect, test } from 'bun:test';
import sql, { bulk } from '@pkgs/sql-root-shared-ts/sql';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';

// regression: upsert-managed-bindings-reordered
test('managed insert values precede the upsert clause parameters', async () => {
  let captured: readonly unknown[] = [];
  const tx = {
    query: async (query: { values: readonly unknown[] }) => {
      captured = query.values;
      return [];
    },
    run: async () => ({ changes: 0, lastInsertRowid: 0 }),
  };
  const now = '2026-10-01T00:00:00.000Z';
  const wrapped = wrapMutationDb(tx, {
    actorId: 'alice',
    deviceId: 'phone',
    accountId: 'alice',
    isAnon: false,
    now: () => new Date(now),
    createId: () => 'id',
  });
  await wrapped.tx.run(
    sql`INSERT INTO notes (id, title) VALUES (${'note'}, ${'Preparing'}) ON CONFLICT (id) DO UPDATE SET title = ${'Ready'}`
  );
  expect(captured).toEqual(['note', 'Preparing', now, now, 'Ready']);
});

test('multi-row bulk inserts inject managed columns into every tuple', async () => {
  let capturedSql = '';
  let capturedValues: readonly unknown[] = [];
  const tx = {
    query: async (query: { sql: string; values: readonly unknown[] }) => {
      capturedSql = query.sql;
      capturedValues = query.values;
      return [];
    },
    run: async () => ({ changes: 0, lastInsertRowid: 0 }),
  };
  const now = '2026-10-01T00:00:00.000Z';
  let seq = 0;
  const wrapped = wrapMutationDb(tx, {
    actorId: 'alice',
    deviceId: 'phone',
    accountId: 'alice',
    isAnon: false,
    now: () => new Date(now),
    createId: () => `gen-${++seq}`,
  });
  await wrapped.tx.run(
    sql`INSERT INTO notes (title) VALUES ${bulk([['First'], ['Second']])} ON CONFLICT (id) DO UPDATE SET title = ${'Updated'}`
  );
  expect(capturedSql).toContain(
    'INSERT INTO notes (title, id, created_at, updated_at) VALUES (?, ?, ?, ?),(?, ?, ?, ?)'
  );
  expect(capturedValues).toEqual([
    'First',
    'gen-1',
    now,
    now,
    'Second',
    'gen-2',
    now,
    now,
    'Updated',
  ]);
});
