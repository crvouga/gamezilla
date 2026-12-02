import { expect, test } from 'bun:test';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql, { ident } from '@pkgs/sql-root-shared-ts/sql';
import { ensureFrameworkSchema } from '@pkgs/sync-engine-client-ts/local-schema';
import { healOptimisticPeerOrphans } from '@pkgs/sync-engine-client-ts/optimistic-peer-rows';
import { SYNC_ENGINE_OPTIMISTIC_PEER_ROWS } from '@pkgs/sync-engine-shared-ts/tables';

const AT = '2026-10-29T00:00:00Z';

// One pending write and one marked peer row per table, so every table must
// consult the pending set to decide the marker is not an orphan.
async function seededDb(size: number): Promise<SqlClient> {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await ensureFrameworkSchema(db);
  await db.run(sql`
    INSERT INTO sync_engine_mutations (id, name, args, client_id, seq, created_at, updated_at, deleted_at)
    VALUES (${'pending-write'}, ${'note'}, ${'{}'}, ${'alice-phone'}, ${1}, ${AT}, ${AT}, ${null})
  `);
  for (let i = 0; i < size; i++) {
    const table = `notes_${i}`;
    await db.run(sql`CREATE TABLE ${ident(table)} (id TEXT PRIMARY KEY)`);
    await db.run(sql`INSERT INTO ${ident(table)} (id) VALUES ('local-note')`);
    await db.run(sql`
      INSERT INTO ${ident(SYNC_ENGINE_OPTIMISTIC_PEER_ROWS)} (
        id, table_name, row_id, mutation_id, created_at, updated_at, deleted_at
      ) VALUES (${`peer-${i}`}, ${table}, ${'local-note'}, ${'pending-write'}, ${AT}, ${AT}, ${null})
    `);
  }
  return db;
}

// regression: sync-peer-healing-repeated-pending-scan
for (const size of [1, 10, 100]) {
  test(`healing ${size} tables scans pending writes once and preserves their rows`, async () => {
    const real = await seededDb(size);
    let pendingReads = 0;
    let writes = 0;
    const db: SqlClient = {
      connect: () => real.connect(),
      disconnect: () => real.disconnect(),
      query: (statement) => {
        if (statement.text.includes('FROM sync_engine_mutations'))
          pendingReads += 1;
        return real.query(statement);
      },
      run: (statement) => {
        writes += 1;
        return real.run(statement);
      },
      prepare: (statement) => real.prepare(statement),
      transaction: (body) => real.transaction(body),
    };
    const tables = Object.fromEntries(
      Array.from({ length: size }, (_, i) => [`notes_${i}`, []])
    );
    expect(
      await healOptimisticPeerOrphans(db, tables, '2026-10-30T00:00:00Z')
    ).toEqual([]);
    expect(pendingReads).toBe(1);
    expect(writes).toBe(0);
  });
}
