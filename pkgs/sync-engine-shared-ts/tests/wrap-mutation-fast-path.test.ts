import { expect, spyOn, test } from 'bun:test';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql, { bulk } from '@pkgs/sql-root-shared-ts/sql';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';
import { Parser } from 'node-sql-parser/build/postgresql';

type Recorded = {
  readonly sql: string;
  readonly values: readonly unknown[];
};

function testEnv() {
  let seq = 0;
  return {
    actorId: 'alice',
    deviceId: 'device-1',
    accountId: 'alice',
    isAnon: false,
    now: () => new Date('2026-12-09T00:00:00.000Z'),
    createId: () => `id-${++seq}`,
  };
}

function recordingTx() {
  const seen: Recorded[] = [];
  const tx: MutationDb = {
    query: async <T>(q: Sql<T>): Promise<T[]> => {
      seen.push({ sql: q.sql, values: q.values });
      return [];
    },
    run: async (q) => {
      seen.push({ sql: q.sql, values: q.values });
      return { changes: 1, lastInsertRowid: 0 };
    },
  };
  return { tx, seen };
}

test('standard SELECT, INSERT, UPSERT, and UPDATE avoid node-sql-parser astify', async () => {
  const astifySpy = spyOn(Parser.prototype, 'astify');
  try {
    const { tx, seen } = recordingTx();
    const wrapped = wrapMutationDb(tx, testEnv());
    await wrapped.tx.query(
      sql<{
        readonly id: string;
        readonly body: string;
      }>`SELECT id, body FROM fast_path_notes WHERE id = ${'n1'} AND deleted_at IS NULL`
    );
    await wrapped.tx.run(
      sql`INSERT INTO fast_path_notes (title, body) VALUES (${'Hello'}, ${'World'})`
    );
    await wrapped.tx.run(
      sql`INSERT INTO fast_path_notes (title) VALUES ${bulk([['A'], ['B']])} ON CONFLICT (id) DO UPDATE SET title = ${'C'}`
    );
    await wrapped.tx.run(
      sql`UPDATE fast_path_notes SET body = ${'Next'} WHERE id = ${'n1'}`
    );
    await wrapped.tx.run(
      sql`UPDATE fast_path_notes SET body = ${'Next2'}, updated_at = ${'2026-12-09T00:00:01.000Z'} WHERE id = ${'n1'}`
    );
    expect(astifySpy).not.toHaveBeenCalled();
    expect(seen[1]?.sql).toContain(
      'INSERT INTO fast_path_notes (title, body, id, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING *'
    );
    expect(seen[2]?.values).toEqual([
      'A',
      'id-2',
      '2026-12-09T00:00:00.000Z',
      '2026-12-09T00:00:00.000Z',
      'B',
      'id-3',
      '2026-12-09T00:00:00.000Z',
      '2026-12-09T00:00:00.000Z',
      'C',
    ]);
    expect(seen[3]?.sql).toContain(
      'UPDATE fast_path_notes SET updated_at = ?, body = ? WHERE id = ? RETURNING *'
    );
    expect(seen[4]?.sql).toContain(
      'UPDATE fast_path_notes SET body = ?, updated_at = ? WHERE id = ? RETURNING *'
    );
  } finally {
    astifySpy.mockRestore();
  }
});

test('forbidden DELETE and read-only table writes are rejected without astify', async () => {
  const astifySpy = spyOn(Parser.prototype, 'astify');
  try {
    const { tx } = recordingTx();
    const wrapped = wrapMutationDb(tx, testEnv());
    await expect(
      wrapped.tx.run(sql`DELETE FROM fast_path_notes WHERE id = ${'n1'}`)
    ).rejects.toThrow(/Hard DELETE/i);
    await expect(
      wrapped.tx.run(
        sql`INSERT INTO sync_engine_query_snapshots (id, scope_hash) VALUES (${'s'}, ${'s'})`
      )
    ).rejects.toThrow(/authoritative query results/i);
    expect(astifySpy).not.toHaveBeenCalled();
  } finally {
    astifySpy.mockRestore();
  }
});

test('non-domain INSERT INTO ... SELECT outbox delivery writes avoid astify', async () => {
  const astifySpy = spyOn(Parser.prototype, 'astify');
  try {
    const { tx, seen } = recordingTx();
    const wrapped = wrapMutationDb(tx, testEnv());
    await wrapped.tx.run(sql`
      INSERT INTO outbox_deliveries (
        id, event_id, consumer_id, attempts, available_at, created_at, updated_at
      )
      SELECT ${'5:evt-1:'} || s.id, e.id, s.id, 0,
             COALESCE(e.available_at, e.created_at), e.created_at, e.created_at
        FROM outbox_events e
        JOIN outbox_subscriptions s ON s.type = e.type
       WHERE e.id = ${'evt-1'}
      ON CONFLICT (event_id, consumer_id) DO NOTHING
    `);
    expect(astifySpy).not.toHaveBeenCalled();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.sql).toContain('INSERT INTO outbox_deliveries');
  } finally {
    astifySpy.mockRestore();
  }
});
