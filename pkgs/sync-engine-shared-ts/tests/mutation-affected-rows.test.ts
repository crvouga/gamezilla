import { expect, test } from 'bun:test';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';

function isRowObject(value: unknown): boolean {
  return typeof value === 'object' && value !== null;
}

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

test('zero-row writes do not mark the table in write capture and partial RETURNING omits incomplete images', async () => {
  const zeroWrapped = wrapMutationDb(
    {
      query: async () => [],
      run: async () => ({ changes: 0, lastInsertRowid: 0 }),
    },
    {
      actorId: 'alice',
      deviceId: 'phone',
      accountId: 'alice',
      isAnon: false,
      now: () => new Date('2026-10-23T00:00:00.000Z'),
      createId: () => 'id',
    }
  );
  await zeroWrapped.tx.run(
    sql`UPDATE chess_multiplayer_games SET rematch_offer_by = ${''} WHERE id = ${'missing'}`
  );
  expect(zeroWrapped.getCapture().tables).toEqual([]);

  const partialWrapped = wrapMutationDb(
    {
      query: async <T extends Record<string, unknown>>(_query: Sql<T>) => {
        const rows: unknown[] = [{ id: 'search-1' }];
        if (!isRowRecords<T>(rows)) throw new TypeError('fake rows');
        return rows;
      },
      run: async () => ({ changes: 1, lastInsertRowid: 0 }),
    },
    {
      actorId: 'alice',
      deviceId: 'phone',
      accountId: 'alice',
      isAnon: false,
      now: () => new Date('2026-10-23T00:00:00.000Z'),
      createId: () => 'id',
    }
  );
  await partialWrapped.tx.query(
    sql<{
      id: string;
    }>`UPDATE chess_opponent_searches SET standing = 'ended' WHERE id = ${'search-1'} RETURNING id`
  );
  expect(partialWrapped.getCapture().tables).toEqual([
    'chess_opponent_searches',
  ]);
  expect(
    partialWrapped.getCapture().images['chess_opponent_searches']
  ).toBeUndefined();
});
