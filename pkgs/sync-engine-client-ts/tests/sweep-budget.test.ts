import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { sqlite } from '@pkgs/db-schema-sqlite-shared-ts/driver';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { SubscriptionRuntime } from '@pkgs/sync-engine-client-ts/subscription-runtime';
import { createTableChangeBus } from '@pkgs/sync-engine-client-ts/table-change-bus';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { syncEngineLocalSchema } from '@pkgs/sync-engine-shared-ts/tables';
import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';

const notesTable = defineTable({
  domain: 'notes',
  name: 'notes',
  columns: { title: 'text' },
});
const notesQuery = defineQuery({
  name: 'notesAll',
  async run() {
    return { notes: [] };
  },
});

const SEEDED_NOTE = {
  id: 'n1',
  title: 'hello',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
};

function wrapCountingDb(inner: SqlClient) {
  let noteSelects = 0;
  const db: SqlClient = {
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    query: (q) => {
      if (/\bFROM\s+"?notes"?\b/i.test(q.sql)) noteSelects += 1;
      return inner.query(q);
    },
    run: (q) => inner.run(q),
    prepare: (q) => inner.prepare(q),
    transaction: (fn) =>
      inner.transaction((tx) =>
        fn({
          ...tx,
          query: (q) => {
            if (/\bFROM\s+"?notes"?\b/i.test(q.sql)) noteSelects += 1;
            return tx.query(q);
          },
        })
      ),
  };
  return {
    db,
    getNoteSelects: () => noteSelects,
    resetNoteSelects: () => {
      noteSelects = 0;
    },
  };
}

function makeBudgetRuntime(args: {
  readonly db: SqlClient;
  readonly bus: ReturnType<typeof createTableChangeBus>;
  readonly getMode: () => 'ok' | 'not_modified';
}) {
  let seq = 0;
  return new SubscriptionRuntime({
    actorId: () => 'actor-1',
    db: args.db,
    queryRegistry: { notesAll: notesQuery },
    postQueries: async (batch): Promise<readonly QueryResponse[]> =>
      batch.map(() =>
        args.getMode() === 'ok'
          ? {
              status: 'ok',
              tables: { notes: [SEEDED_NOTE] },
              hash: 'hash-1',
              checkpoint: `cp-${String(++seq)}`,
            }
          : { status: 'not_modified' }
      ),
    getMergeDeps: () => ({
      db: args.db,
      registry: {},
      clientId: 'client-1',
      env: {
        actorId: 'actor-1',
        deviceId: 'dev-1',
        accountId: 'actor-1',
        isAnon: false,
        now: () => new Date(1_000),
        createId: () => `id-${String(++seq)}`,
      },
      bus: args.bus,
      replayPending: async () => undefined,
      hasPending: async () => false,
    }),
    onError: (err) => {
      throw err;
    },
    onSynced: () => undefined,
    timers: createHarnessClock().timers,
    coalesceMs: 0,
    reconcileIntervalMs: 0,
  });
}

async function openBudgetFixture() {
  const inner = SqlClientImplMockingbirdSqlite.open();
  await sqlite(syncEngineLocalSchema, inner).reconcile();
  await sqlite(registerTables([notesTable]), inner).reconcile();
  await inner.run(
    sql`INSERT INTO notes (id, title, created_at, updated_at, deleted_at) VALUES ('n1', 'hello', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', NULL)`
  );
  const counting = wrapCountingDb(inner);
  const bus = createTableChangeBus();
  let mode: 'ok' | 'not_modified' = 'ok';
  const runtime = makeBudgetRuntime({
    db: counting.db,
    bus,
    getMode: () => mode,
  });
  return {
    inner,
    bus,
    runtime,
    counting,
    setMode: (next: 'ok' | 'not_modified') => {
      mode = next;
    },
  };
}

test('clean scopes skip entity re-hash on idle, unrelated, and metadata bus emits; dirty not_modified hashes once', async () => {
  const f = await openBudgetFixture();
  f.runtime.start();
  try {
    const sub = f.runtime.subscribe({ name: 'notesAll', params: {} });
    await sub.waitForFirstSync();
    f.setMode('not_modified');

    f.counting.resetNoteSelects();
    await f.runtime.wakeAllAndDrain();
    expect(f.counting.getNoteSelects()).toBe(0);

    f.bus.emit(['unrelated_table']);
    await f.runtime.wakeAllAndDrain();
    expect(f.counting.getNoteSelects()).toBe(0);

    f.bus.emit(['sync_engine_query_snapshots', 'sync_engine_scope_meta']);
    await f.runtime.wakeAllAndDrain();
    expect(f.counting.getNoteSelects()).toBe(0);

    f.bus.emit(['notes']);
    await f.runtime.wakeAllAndDrain();
    expect(f.counting.getNoteSelects()).toBeLessThanOrEqual(1);

    f.counting.resetNoteSelects();
    await f.runtime.wakeAllAndDrain();
    expect(f.counting.getNoteSelects()).toBe(0);
  } finally {
    await f.runtime.stopAndDrain();
    await f.inner.disconnect();
  }
});
