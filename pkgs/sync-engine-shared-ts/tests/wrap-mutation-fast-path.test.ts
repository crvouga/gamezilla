import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql, { bulk } from '@pkgs/sql-root-shared-ts/sql';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';

type RecordedQuery = {
  readonly sql: string;
  readonly values: readonly unknown[];
};

function isRowObject(value: unknown): boolean {
  return typeof value === 'object' && value !== null;
}

function isRowRecords<T extends Record<string, unknown>>(
  rows: readonly unknown[]
): rows is T[] {
  return rows.every(isRowObject);
}

function createRecordingTx(): {
  readonly tx: MutationDb;
  readonly executed: RecordedQuery[];
} {
  const executed: RecordedQuery[] = [];
  const query = async <T extends Record<string, unknown>>(
    statement: Sql<T>
  ): Promise<T[]> => {
    executed.push({ sql: statement.sql, values: statement.values });
    const rows: unknown[] = /^SELECT/i.test(statement.sql.trimStart())
      ? [{ id: 'row-1' }]
      : [{ id: 'row-1', title: 'ok' }];
    if (!isRowRecords<T>(rows)) throw new TypeError('fake rows');
    return rows;
  };
  const tx: MutationDb = {
    query,
    run: async (statement) => {
      executed.push({ sql: statement.sql, values: statement.values });
      return { changes: 1, lastInsertRowid: 0 };
    },
  };
  return { tx, executed };
}

test('wrap-mutation-db does not statically import node-sql-parser on the hot path', () => {
  const wrapSource = readFileSync(
    resolve(import.meta.dir, '../src/wrap-mutation-db.ts'),
    'utf8'
  );
  const injectSource = readFileSync(
    resolve(import.meta.dir, '../src/inject-managed-columns.ts'),
    'utf8'
  );
  expect(wrapSource).not.toMatch(
    /^import\s+(?!type\b).*from\s+['"]\.\/classify['"]/m
  );
  expect(injectSource).not.toMatch(
    /^import\s+(?!type\b).*from\s+['"]\.\/classify['"]/m
  );
});

test('wrapMutationDb fast path handles SELECT, INSERT, UPSERT, UPDATE, and rejects hard DELETE / read-only writes identically', async () => {
  const { tx, executed } = createRecordingTx();
  let seq = 0;
  const nowIso = '2026-12-08T12:00:00.000Z';
  const wrapped = wrapMutationDb(tx, {
    actorId: 'alice',
    deviceId: 'dev',
    accountId: 'alice',
    isAnon: false,
    now: () => new Date(nowIso),
    createId: () => `id-${++seq}`,
  });

  const rows = await wrapped.tx.query(
    sql<{ id: string }>`SELECT id FROM notes WHERE id = ${'row-1'} LIMIT 1`
  );
  expect(rows).toEqual([{ id: 'row-1' }]);

  await wrapped.tx.run(
    sql`INSERT INTO notes (title) VALUES ${bulk([['A'], ['B']])} ON CONFLICT (id) DO UPDATE SET title = ${'C'}`
  );
  expect(executed.at(-1)?.sql).toContain(
    'INSERT INTO notes (title, id, created_at, updated_at) VALUES (?, ?, ?, ?),(?, ?, ?, ?)'
  );
  expect(executed.at(-1)?.sql).toContain('RETURNING *');
  expect(executed.at(-1)?.values).toEqual([
    'A',
    'id-1',
    nowIso,
    nowIso,
    'B',
    'id-2',
    nowIso,
    nowIso,
    'C',
  ]);

  await wrapped.tx.run(
    sql`UPDATE notes SET title = ${'Updated'} WHERE id = ${'row-1'}`
  );
  expect(executed.at(-1)?.sql).toMatch(/SET\s+updated_at\s*=\s*\?,/i);
  expect(executed.at(-1)?.values).toEqual([nowIso, 'Updated', 'row-1']);

  await expect(
    wrapped.tx.run(sql`DELETE FROM notes WHERE id = ${'row-1'}`)
  ).rejects.toThrow(/Hard DELETE FROM notes is forbidden/);
  await expect(
    wrapped.tx.run(
      sql`INSERT INTO sync_engine_query_snapshots (id) VALUES (${'s1'})`
    )
  ).rejects.toThrow(/cannot write it/);
  expect(wrapped.getCapture().tables).toEqual(['notes']);
});
