import { expect, test } from 'bun:test';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import { unsafe } from '@pkgs/sql-root-shared-ts/sql';
import { migrateLocalSchema } from '@pkgs/sync-engine-client-ts/local-schema-migrate';
import { exampleLocalSchema } from '@pkgs/sync-engine-harness-ts/local-schema';

const EPOCH = 13;

const TABLES_WITH_UNIQUE_INDEX = [
  'sync_engine_scope_meta',
  'sync_engine_push_applied',
  'sync_engine_optimistic_peer_rows',
] as const;

async function dropUniqueIndexes(db: SqlClient, table: string): Promise<void> {
  await db.run(
    unsafe(`CREATE TABLE "${table}_copy" AS SELECT * FROM "${table}"`)
  );
  await db.run(unsafe(`DROP TABLE "${table}"`));
  await db.run(unsafe(`ALTER TABLE "${table}_copy" RENAME TO "${table}"`));
}

async function uniqueIndexCount(db: SqlClient, table: string): Promise<number> {
  const rows = await db.query(
    unsafe<{ unique: number; origin: string }>(`PRAGMA index_list("${table}")`)
  );
  return rows.filter((row) => Number(row.unique) === 1 && row.origin === 'c')
    .length;
}

// regression: local-cache-tables-missing-unique-indexes
test('a device whose cache tables lack their unique indexes boots and rebuilds them', async () => {
  const db = SqlClientImplBunSqlite.openMemory();
  await db.connect();
  try {
    await migrateLocalSchema(db, exampleLocalSchema, { schemaEpoch: EPOCH });
    for (const table of TABLES_WITH_UNIQUE_INDEX) {
      await dropUniqueIndexes(db, table);
      expect(await uniqueIndexCount(db, table)).toBe(0);
    }
    const replay = await migrateLocalSchema(db, exampleLocalSchema, {
      schemaEpoch: EPOCH,
    });
    expect(replay).toBe(true);
    for (const table of TABLES_WITH_UNIQUE_INDEX) {
      expect(await uniqueIndexCount(db, table)).toBe(1);
    }
  } finally {
    await db.disconnect();
  }
});
