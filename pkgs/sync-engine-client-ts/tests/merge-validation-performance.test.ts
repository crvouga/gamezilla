import { expect, test } from 'bun:test';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  assertCompleteNewRowImages,
  IncompleteRowImageError,
} from '@pkgs/sync-engine-client-ts/merge-upsert';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';

async function fixture(held: readonly string[] = []) {
  const real = SqlClientImplMockingbirdSqlite.open();
  await real.connect();
  await real.run(
    sql`CREATE TABLE notes (id TEXT PRIMARY KEY, body TEXT, deleted_at TEXT, created_at TEXT, updated_at TEXT)`
  );
  for (const id of held) {
    await real.run(sql`INSERT INTO notes (id, body) VALUES (${id}, ${'kept'})`);
  }
  const reads: Sql<Record<string, unknown>>[] = [];
  const db: SqlClient = {
    connect: () => real.connect(),
    disconnect: () => real.disconnect(),
    query: (statement) => {
      if (!statement.text.startsWith('PRAGMA')) reads.push(statement);
      return real.query(statement);
    },
    run: (statement) => real.run(statement),
    prepare: (statement) => real.prepare(statement),
    transaction: (body) => real.transaction(body),
  };
  return { db, reads };
}

// regression: sync-complete-images-redundant-reads
for (const size of [1, 999, 1000, 10_000]) {
  test(`complete push images require no existence reads at ${size} rows`, async () => {
    const { db, reads } = await fixture();
    const rows = Array.from({ length: size }, (_, i) => ({
      id: `note-${i}`,
      body: 'saved',
      deleted_at: null,
    }));
    await assertCompleteNewRowImages(db, 'notes', rows);
    expect(reads).toHaveLength(0);
  });
}

test('partial image reads scale with unique partial ids, not the push size', async () => {
  const { db, reads } = await fixture(['held']);
  const rows: QueryRow[] = Array.from({ length: 10_000 }, (_, i) => ({
    id: `note-${i}`,
    body: 'saved',
    deleted_at: null,
  }));
  rows.push(...Array.from({ length: 2000 }, () => ({ id: 'held' })));
  await assertCompleteNewRowImages(db, 'notes', rows);
  expect(reads).toHaveLength(1);
  expect(reads[0]?.values).toEqual(['held']);
});

test('partial image lookups respect the mobile SQLite binding budget', async () => {
  const ids = Array.from({ length: 2000 }, (_, i) => `held-${i}`);
  const { db, reads } = await fixture(ids);
  await assertCompleteNewRowImages(
    db,
    'notes',
    ids.map((id) => ({ id }))
  );
  expect(reads.map((read) => read.values.length)).toEqual([999, 999, 2]);
});

test('a complete sibling does not make a missing partial image safe to insert', async () => {
  const { db } = await fixture();
  await expect(
    assertCompleteNewRowImages(db, 'notes', [
      { id: 'new', body: 'saved', deleted_at: null },
      { id: 'new', deleted_at: null },
    ])
  ).rejects.toBeInstanceOf(IncompleteRowImageError);
});

test('invalid ids are ignored and held partial rows retain the existing allowance', async () => {
  const { db, reads } = await fixture(['held']);
  await assertCompleteNewRowImages(db, 'notes', [
    { id: '' },
    { id: null },
    { id: 'held', body: 'changed' },
  ]);
  expect(reads).toHaveLength(1);
});
