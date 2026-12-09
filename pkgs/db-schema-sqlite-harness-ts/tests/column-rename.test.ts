import { describe, expect, test } from 'bun:test';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { diffSnapshots } from '@pkgs/db-schema-root-shared-ts/schema-evolution';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import { raw } from '@pkgs/sql-root-shared-ts/sql';

const BEFORE = defineTable({
  domain: 'rooms',
  name: 'rooms',
  columns: { ended_at: 'timestamp' },
});

// The first release of a rename: the new column is added beside the old one,
// which stays declared (and written), and is backfilled from it.
const DURING = defineTable({
  domain: 'rooms',
  name: 'rooms',
  columns: {
    ended_at: 'timestamp',
    stopped_at: { type: 'timestamp', renamedFrom: 'ended_at' },
  },
  partialIndexes: [{ columns: ['updated_at'], whereNull: ['stopped_at'] }],
});

// A later release retires the old name: it becomes a tombstone.
const AFTER = defineTable({
  domain: 'rooms',
  name: 'rooms',
  columns: { stopped_at: { type: 'timestamp', renamedFrom: 'ended_at' } },
  retiredColumns: [
    { name: 'ended_at', type: 'timestamp', note: 'renamed to stopped_at' },
  ],
});

type Row = { readonly id: string; readonly stopped_at: string | null };

async function stoppedAt(db: SqlClientImplBunSqlite): Promise<Row[]> {
  return await db.query<Row>(
    raw<Row>(`SELECT id, stopped_at FROM rooms ORDER BY id`)
  );
}

describe('a column rename that keeps the old name beside the new one', () => {
  test('an existing table gains the new column, backfilled from the old', async () => {
    const db = SqlClientImplBunSqlite.open(':memory:');
    await reconcileSqliteSchema(db, registerTables([BEFORE]));
    await db.run(
      raw(
        `INSERT INTO rooms (id, ended_at) VALUES ('a', '2026-01-01T00:00:00.000Z'), ('b', NULL)`
      )
    );
    await reconcileSqliteSchema(db, registerTables([DURING]));
    expect(await stoppedAt(db)).toEqual([
      { id: 'a', stopped_at: '2026-01-01T00:00:00.000Z' },
      { id: 'b', stopped_at: null },
    ]);
    const old = await db.query<{ ended_at: string | null }>(
      raw<{ ended_at: string | null }>(
        `SELECT ended_at FROM rooms WHERE id = 'a'`
      )
    );
    expect(old[0]?.ended_at).toBe('2026-01-01T00:00:00.000Z');
  });

  test('a new table has both columns', async () => {
    const db = SqlClientImplBunSqlite.open(':memory:');
    await reconcileSqliteSchema(db, registerTables([DURING]));
    await db.run(
      raw(`INSERT INTO rooms (id, ended_at, stopped_at) VALUES ('a', 't', 't')`)
    );
    expect(await stoppedAt(db)).toEqual([{ id: 'a', stopped_at: 't' }]);
  });

  test('reconciling again changes nothing, and never re-copies over newer values', async () => {
    const db = SqlClientImplBunSqlite.open(':memory:');
    await reconcileSqliteSchema(db, registerTables([BEFORE]));
    await db.run(raw(`INSERT INTO rooms (id, ended_at) VALUES ('a', 'old')`));
    await reconcileSqliteSchema(db, registerTables([DURING]));
    await db.run(raw(`UPDATE rooms SET stopped_at = 'newer' WHERE id = 'a'`));
    await reconcileSqliteSchema(db, registerTables([DURING]));
    expect(await stoppedAt(db)).toEqual([{ id: 'a', stopped_at: 'newer' }]);
  });

  test('retiring the old name later keeps its column and every value', async () => {
    const db = SqlClientImplBunSqlite.open(':memory:');
    await reconcileSqliteSchema(db, registerTables([DURING]));
    await db.run(
      raw(`INSERT INTO rooms (id, ended_at, stopped_at) VALUES ('a', 'x', 'x')`)
    );
    await reconcileSqliteSchema(db, registerTables([AFTER]));
    const old = await db.query<{ ended_at: string | null }>(
      raw<{ ended_at: string | null }>(`SELECT ended_at FROM rooms`)
    );
    expect(old[0]?.ended_at).toBe('x');
    expect(await stoppedAt(db)).toEqual([{ id: 'a', stopped_at: 'x' }]);
  });
});

describe('the rules around a rename that keeps the old name', () => {
  test('every step of the rename is an evolvable change', () => {
    const before = registerTables([BEFORE]).snapshot();
    const during = registerTables([DURING]).snapshot();
    const after = registerTables([AFTER]).snapshot();
    expect(diffSnapshots(before, during)).toEqual([]);
    expect(diffSnapshots(during, after)).toEqual([]);
  });

  test('the old column cannot be dropped without a tombstone', () => {
    const during = registerTables([DURING]).snapshot();
    const dropped = registerTables([
      defineTable({
        domain: 'rooms',
        name: 'rooms',
        columns: { stopped_at: 'timestamp' },
      }),
    ]).snapshot();
    expect(diffSnapshots(during, dropped).map((v) => v.rule)).toEqual([
      'column-removed',
    ]);
  });

  test('a column cannot be renamed from itself', () => {
    expect(() =>
      defineTable({
        domain: 'rooms',
        name: 'rooms',
        columns: {
          stopped_at: { type: 'timestamp', renamedFrom: 'stopped_at' },
        },
      })
    ).toThrow('cannot be the column itself');
  });

  test('a widening still requires the old column to be retired', () => {
    expect(() =>
      defineTable({
        domain: 'rooms',
        name: 'rooms',
        columns: {
          n: 'integer',
          wide: { type: 'integer', widenedFrom: 'n' },
        },
      })
    ).toThrow('still declared');
  });
});
