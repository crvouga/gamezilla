import { expect, test } from 'bun:test';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  RECEIPT_FIRST_LOOKBACK_MS,
  RECEIPT_SETTLE_MS,
  type ReceiptVerdict,
  reconcileMutationReceipts,
} from '@pkgs/sync-engine-server-ts/reconcile-mutation-receipts';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';

const T = Date.parse('2026-10-01T00:00:00.000Z');
const SETTLED = T + 60_000 + RECEIPT_SETTLE_MS;
const PERSISTED = 'app.mutation.persisted';
const REJECTED = 'app.mutation.rejected';

type Receipt = {
  readonly mutation: string;
  readonly client: string;
  readonly seq: number;
  readonly status: 'applied' | 'rejected';
  /** Seconds after `T` it was stored. */
  readonly at: number;
  /** Replay log records of its outcome, by event name, for one person. */
  readonly logged: readonly string[];
  readonly user: string;
};

async function openReceipts(receipts: readonly Receipt[]): Promise<SqlClient> {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await reconcileSqliteSchema(db, syncEngineServerSchema, {
    ownership: 'declared-only',
  });
  let events = 0;
  for (const r of receipts) {
    const at = new Date(T + r.at * 1_000).toISOString();
    await db.run(sql`
      INSERT INTO sync_engine_mutations_applied (id, mutation_id, client_id, seq, status, created_at, updated_at, deleted_at)
      VALUES (${`applied:${r.mutation}`}, ${r.mutation}, ${r.client}, ${r.seq}, ${r.status}, ${at}, ${at}, ${null})
    `);
    for (const name of r.logged)
      await db.run(sql`
        INSERT INTO sync_engine_observability_events (id, event_name, user_id, mutation_id, created_at, updated_at, deleted_at)
        VALUES (${`event-${++events}`}, ${name}, ${r.user}, ${r.mutation}, ${at}, ${at}, ${null})
      `);
  }
  return db;
}

const alice = (
  mutation: string,
  seq: number,
  at: number,
  outcome: Partial<Pick<Receipt, 'logged' | 'status'>> = {}
): Receipt => ({
  mutation,
  client: 'phone',
  seq,
  status: outcome.status ?? 'applied',
  at,
  logged: outcome.logged ?? [PERSISTED],
  user: 'alice',
});

async function pass(db: SqlClient, nowMs: number, limit?: number) {
  const reported: ReceiptVerdict[] = [];
  await reconcileMutationReceipts(db, {
    now: () => nowMs,
    report: (verdict) => reported.push(verdict),
    ...(limit === undefined ? {} : { limit }),
  });
  return reported.map(
    (v) =>
      `${v.mutationId}:${v.problems.length === 0 ? 'kept' : v.problems.join('+')}`
  );
}

test('each confirmed change is checked for loss, duplication and order', async () => {
  const db = await openReceipts([
    alice('a1', 1, 1),
    alice('a2', 2, 2, { logged: [PERSISTED, PERSISTED] }),
    alice('a3', 3, 3, { logged: [] }),
    // seq 5 was stored before seq 4: the device's order was not kept.
    alice('a5', 5, 4),
    alice('a4', 4, 5),
    alice('a6', 6, 6, { logged: [REJECTED], status: 'rejected' }),
    // A refused change whose log says it was kept.
    alice('a7', 7, 7, { logged: [PERSISTED], status: 'rejected' }),
    // Bob signed in on the same device later: his own sequence is apart.
    { ...alice('b1', 1, 8), user: 'bob' },
    { ...alice('b2', 2, 9), user: 'bob' },
  ]);
  try {
    expect(await pass(db, SETTLED)).toEqual([
      'a1:kept',
      'a2:duplicated',
      'a3:lost',
      'a5:out_of_order',
      'a4:kept',
      'a6:kept',
      'a7:lost',
      'b1:kept',
      'b2:kept',
    ]);
    expect(await pass(db, SETTLED + 60_000)).toEqual([]);
  } finally {
    await db.disconnect();
  }
});

test('a receipt is left until it has settled, then checked once', async () => {
  const db = await openReceipts([alice('a1', 1, 1), alice('a2', 2, 30)]);
  try {
    const firstSettled = T + 1_000 + RECEIPT_SETTLE_MS;
    expect(await pass(db, firstSettled)).toEqual(['a1:kept']);
    expect(await pass(db, firstSettled + 1_000)).toEqual([]);
    expect(await pass(db, T + 30_000 + RECEIPT_SETTLE_MS)).toEqual(['a2:kept']);
  } finally {
    await db.disconnect();
  }
});

test('a pass checks a bounded batch and the next one continues after it', async () => {
  const db = await openReceipts([
    alice('a1', 1, 1),
    alice('a2', 2, 1),
    alice('a3', 3, 1),
  ]);
  try {
    expect(await pass(db, SETTLED, 2)).toEqual(['a1:kept', 'a2:kept']);
    expect(await pass(db, SETTLED, 2)).toEqual(['a3:kept']);
    expect(await pass(db, SETTLED, 2)).toEqual([]);
  } finally {
    await db.disconnect();
  }
});

test('the first pass starts a bounded time back, not at the beginning', async () => {
  const db = await openReceipts([
    alice('old', 1, 1),
    alice('recent', 2, 7_200),
  ]);
  try {
    const now = T + 7_200_000 + RECEIPT_SETTLE_MS;
    expect(now - RECEIPT_SETTLE_MS - RECEIPT_FIRST_LOOKBACK_MS).toBeGreaterThan(
      T + 1_000
    );
    expect(await pass(db, now)).toEqual(['recent:kept']);
  } finally {
    await db.disconnect();
  }
});
