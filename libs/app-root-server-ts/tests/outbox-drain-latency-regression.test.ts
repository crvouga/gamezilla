import { expect, test } from 'bun:test';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';

const Ping = createMessageNamespace('outbox-latency', 'test')(
  'ping',
  (value): value is { n: number } =>
    isPlainRecord(value) && typeof value['n'] === 'number'
);

async function yieldMicrotasks(steps: number): Promise<void> {
  for (let i = 0; i < steps; i += 1) {
    await Promise.resolve();
  }
}

function wrapTracker(inner: SqlClient) {
  let transactions = 0;
  let statements = 0;
  let inFlight = 0;
  let waves = 0;
  const waveOf: Array<{ readonly sql: string; readonly wave: number }> = [];
  const track = async <T>(text: string, work: () => Promise<T>): Promise<T> => {
    statements += 1;
    if (inFlight === 0) waves += 1;
    const currentWave = waves;
    inFlight += 1;
    waveOf.push({ sql: text.trim(), wave: currentWave });
    await yieldMicrotasks(2);
    try {
      return await work();
    } finally {
      inFlight -= 1;
    }
  };
  const wrapLeaf = (client: SqlClient): SqlClient => ({
    connect: () => client.connect(),
    disconnect: () => client.disconnect(),
    prepare: (q) => client.prepare(q),
    query: (q) => track(q.sql, () => client.query(q)),
    run: (q) => track(q.sql, () => client.run(q)),
    transaction: (fn, mode) => client.transaction(fn, mode),
  });
  const db: SqlClient = {
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    prepare: (q) => inner.prepare(q),
    query: (q) => track(q.sql, () => inner.query(q)),
    run: (q) => track(q.sql, () => inner.run(q)),
    transaction: (fn, mode) => {
      transactions += 1;
      return inner.transaction((tx) => fn(wrapLeaf(tx)), mode);
    },
  };
  return {
    db,
    waveOf,
    transactions: () => transactions,
    statements: () => statements,
    reset: () => {
      transactions = 0;
      statements = 0;
      waves = 0;
      waveOf.length = 0;
    },
  };
}

test('drainOutbox executes zero transactions and zero statements when no foreground consumers match', async () => {
  const raw = SqlClientImplBunSqlite.open(':memory:');
  await raw.connect();
  try {
    await reconcileOutbox(raw);
    const tracker = wrapTracker(raw);
    const result = await drainOutbox({
      db: tracker.db,
      clock: { now: () => Date.UTC(2026, 11, 9) },
      createId: () => 'id-1',
      registry: new OutboxConsumerRegistry(),
      eventIds: ['evt-telemetry-only'],
    });
    expect(result.processed).toBe(0);
    expect(tracker.transactions()).toBe(0);
    expect(tracker.statements()).toBe(0);
  } finally {
    await raw.disconnect();
  }
});

function assertPipelinedDeliveryWaves(
  waveOf: readonly { readonly sql: string; readonly wave: number }[]
) {
  const lockEntry = waveOf.find((entry) =>
    entry.sql.includes('UPDATE outbox_deliveries SET updated_at = updated_at')
  );
  const loadEntry = waveOf.find(
    (entry) =>
      entry.sql.includes('FROM outbox_events') && entry.sql.includes('payload')
  );
  const savepointEntry = waveOf.find((entry) =>
    entry.sql.includes('SAVEPOINT outbox_delivery')
  );
  const handlerEntry = waveOf.find((entry) =>
    entry.sql.includes('SELECT 1 AS handler_read')
  );
  expect(lockEntry).toBeDefined();
  expect(loadEntry).toBeDefined();
  expect(loadEntry?.wave).toBe(lockEntry?.wave);
  expect(savepointEntry).toBeDefined();
  expect(handlerEntry).toBeDefined();
  expect(handlerEntry?.wave).toBe(savepointEntry?.wave);
}

test('drainOutbox skips opening a materialize transaction when no deliveries are missing and pipelines claim lock with event load', async () => {
  const raw = SqlClientImplBunSqlite.open(':memory:');
  await raw.connect();
  try {
    await reconcileOutbox(raw);
    const clock = { now: () => Date.UTC(2026, 11, 9) };
    let seq = 0;
    const createId = () => `id-${++seq}`;
    const registry = new OutboxConsumerRegistry();
    registry.register({
      id: 'worker',
      on: Ping,
      handler: async (ctx) => {
        await ctx.tx.query(
          sql<{ handler_read: number }>`SELECT 1 AS handler_read`
        );
      },
    });
    const outbox = new Outbox({
      tx: raw,
      env: { now: () => new Date(clock.now()), createId },
    });
    await outbox.send({ id: 'evt-1', message: Ping({ n: 1 }) });

    const tracker = wrapTracker(raw);
    const first = await drainOutbox({
      db: tracker.db,
      clock,
      createId,
      registry,
      eventIds: ['evt-1'],
    });
    expect(first.processed).toBe(1);
    assertPipelinedDeliveryWaves(tracker.waveOf);

    tracker.reset();
    const second = await drainOutbox({
      db: tracker.db,
      clock,
      createId,
      registry,
      eventIds: ['evt-1'],
    });
    expect(second.processed).toBe(0);
    expect(tracker.transactions()).toBe(0);
  } finally {
    await raw.disconnect();
  }
});
