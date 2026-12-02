import { expect, test } from 'bun:test';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';

function isRowObject(value: unknown): boolean {
  return typeof value === 'object' && value !== null;
}

// Runtime check that every fake row is an object; the generic row type is
// promised by the caller's `Sql<T>`, not produced here.
function isRowRecords<T extends Record<string, unknown>>(
  rows: readonly unknown[]
): rows is T[] {
  return rows.every(isRowObject);
}

// regression: mutation-write-zero-affected-rows
test('mutation writes preserve affected row counts for conditional updates', async () => {
  const returned: unknown[] = [{ id: 'river', edition: 1 }];
  const tx: MutationDb = {
    query: async <T extends Record<string, unknown>>(_query: Sql<T>) => {
      if (!isRowRecords<T>(returned))
        throw new TypeError('fake rows are not records');
      return returned;
    },
    run: async () => ({ changes: 0, lastInsertRowid: 0 }),
  };
  const wrapped = wrapMutationDb(tx, {
    actorId: 'alice',
    deviceId: 'phone',
    accountId: 'alice',
    isAnon: false,
    now: () => new Date('2026-10-23T00:00:00.000Z'),
    createId: () => 'id',
  });
  const statement = sql`UPDATE puzzles SET edition = ${1} WHERE id = ${'river'} AND edition = ${0}`;
  expect((await wrapped.tx.run(statement)).changes).toBe(1);
  expect(wrapped.getCapture().images['puzzles']).toHaveLength(1);
  returned.length = 0;
  expect((await wrapped.tx.run(statement)).changes).toBe(0);
});
