import { expect, test } from 'bun:test';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';

function wrapped() {
  const statements: string[] = [];
  const tx: MutationDb = {
    query: async <T>(query: Sql<T>) => {
      statements.push(query.sql);
      return [] as unknown as T[];
    },
    run: async (query) => {
      statements.push(query.sql);
      return { changes: 1, lastInsertRowid: 0 };
    },
  };
  const db = wrapMutationDb(tx, {
    actorId: 'alice',
    deviceId: 'phone',
    accountId: 'alice',
    isAnon: false,
    now: () => new Date(0),
    createId: () => 'id',
  });
  return { db, statements };
}

// regression: mutation-writes-authoritative-result-snapshot
test('an application mutation cannot write an authoritative query-result snapshot', async () => {
  const { db, statements } = wrapped();
  const writes = [
    sql`INSERT INTO sync_engine_query_snapshots (id, scope_hash, value) VALUES (${'s'}, ${'s'}, ${'{"won":99}'})`,
    sql`UPDATE sync_engine_query_snapshots SET value = ${'{"won":99}'} WHERE scope_hash = ${'s'}`,
    sql`DELETE FROM sync_engine_query_snapshots WHERE scope_hash = ${'s'}`,
  ];
  for (const write of writes) {
    await expect(db.tx.run(write)).rejects.toThrow();
  }
  expect(statements).toEqual([]);
});
