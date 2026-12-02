import { expect, test } from 'bun:test';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { storedReplayVerdict } from '@pkgs/sync-engine-server-ts/stored-replay-verdict';
import {
  mutationAppliedId,
  syncEngineServerSchema,
} from '@pkgs/sync-engine-shared-ts/tables';

const AT = '2026-09-01T12:00:00.000Z';

const DECISION = {
  decision: {
    reason: 'requires_account',
    allowed: false,
    unlockRef: 'matchmaking:use#requires_account',
    policyVersion: '2026-10-23.1',
  },
};

async function txWithStoredRejection(storedMeta: unknown): Promise<SqlTx> {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await reconcileSqliteSchema(db, syncEngineServerSchema);
  await db.run(
    sql`INSERT INTO sync_engine_mutations_applied (id, mutation_id, client_id, seq, status, created_at, updated_at, deleted_at) VALUES (${mutationAppliedId('find-opponent')}, ${'find-opponent'}, ${'phone'}, ${1}, ${'rejected'}, ${AT}, ${AT}, ${null})`
  );
  await db.run(
    sql`INSERT INTO sync_engine_write_rejections (id, mutation_id, client_id, code, message, meta, created_at, updated_at, deleted_at, acknowledged) VALUES (${'rejection-1'}, ${'find-opponent'}, ${'phone'}, ${'requires_account'}, ${'Permission denied: matchmaking:use'}, ${null}, ${AT}, ${AT}, ${null}, ${0})`
  );
  return {
    query: (query) =>
      db
        .query(query)
        .then((rows) => rows.map((row) => ({ ...row, meta: storedMeta }))),
    run: (query) => db.run(query),
  };
}

// regression: stored-rejection-jsonb-meta-crash
test('a repeated upload reads refusal details Postgres already parsed', async () => {
  expect(
    await storedReplayVerdict(
      await txWithStoredRejection(DECISION),
      'find-opponent'
    )
  ).toEqual({
    status: 'rejected',
    code: 'requires_account',
    message: 'Permission denied: matchmaking:use',
    meta: DECISION,
  });
});

test('a repeated upload reads refusal details stored as text', async () => {
  expect(
    await storedReplayVerdict(
      await txWithStoredRejection(JSON.stringify(DECISION)),
      'find-opponent'
    )
  ).toMatchObject({ status: 'rejected', meta: DECISION });
});
