import { expect, test } from 'bun:test';
import {
  drainCommittedMutationOutbox,
  scopeMutationOutbox,
} from '@libs/app-root-server-ts/mutation-outbox';
import { requestOutboxRegistry } from '@libs/app-root-server-ts/outbox-drain';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import { syncOutboxSubscriptions } from '@pkgs/outbox-shared-ts/subscriptions';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import {
  attachRequestReadScope,
  getRequestReadScope,
} from '@pkgs/sql-client-root-shared-ts/statement-cache';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import type { WriteCaptureSnapshot } from '@pkgs/sync-engine-shared-ts/write-capture';

const ns = createMessageNamespace('save-outbox-latency');
const valid = (value: unknown): value is { readonly n: number } =>
  isPlainRecord(value) && typeof value['n'] === 'number';
const TelemetryEvent = ns('telemetry', valid);
const ScheduledEvent = ns('scheduled', valid);
const ForegroundEvent = ns('foreground', valid);

async function yieldMicrotasks(steps: number): Promise<void> {
  for (let i = 0; i < steps; i += 1) {
    await Promise.resolve();
  }
}

type WaveTracker = {
  readonly db: SqlClient;
  readonly statements: string[];
  readonly transactions: () => number;
  readonly waves: () => number;
  readonly reset: () => void;
};

function wrapWaveTracker(inner: SqlClient): WaveTracker {
  const statements: string[] = [];
  let txCount = 0;
  let inFlight = 0;
  let waveCount = 0;
  const runTracked = async <T>(
    text: string,
    exec: () => Promise<T>
  ): Promise<T> => {
    statements.push(text.trim());
    if (inFlight === 0) waveCount += 1;
    inFlight += 1;
    try {
      await yieldMicrotasks(2);
      return await exec();
    } finally {
      inFlight -= 1;
    }
  };
  const wrapTx = (tx: SqlClient): SqlClient => ({
    connect: () => tx.connect(),
    disconnect: () => tx.disconnect(),
    prepare: (q) => tx.prepare(q),
    query: (q) => runTracked(q.sql, () => tx.query(q)),
    run: (q) => runTracked(q.sql, () => tx.run(q)),
    transaction: (fn, mode) => {
      txCount += 1;
      return tx.transaction(fn, mode);
    },
  });
  const db: SqlClient = {
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    prepare: (q) => inner.prepare(q),
    query: (q) => runTracked(q.sql, () => inner.query(q)),
    run: (q) => runTracked(q.sql, () => inner.run(q)),
    transaction: (fn, mode) => {
      txCount += 1;
      return inner.transaction((tx) => fn(wrapTx(tx)), mode);
    },
  };
  return {
    db,
    statements,
    transactions: () => txCount,
    waves: () => waveCount,
    reset: () => {
      statements.length = 0;
      txCount = 0;
      waveCount = 0;
    },
  };
}

test('scopeMutationOutbox preserves RequestReadScope so permission reads stay cached', () => {
  const baseTx: SqlTx = {
    query: async () => [],
    run: async () => ({ changes: 0, lastInsertRowid: 0 }),
  };
  const scopedBase = attachRequestReadScope(baseTx);
  const expectedScope = getRequestReadScope(scopedBase);
  const wrapped = scopeMutationOutbox({
    tx: scopedBase,
    auth: {
      actorId: 'alice',
      deviceId: 'dev-1',
      accountId: 'alice',
      isAnon: false,
    },
    mutationId: 'mut-1',
  });
  expect(getRequestReadScope(wrapped)).toBe(expectedScope);
});

function nonDueCaptures(nowMs: number): readonly WriteCaptureSnapshot[] {
  return [
    {
      tables: ['outbox_events'],
      ids: { outbox_events: ['evt-telemetry', 'evt-future'] },
      images: {
        outbox_events: [
          {
            id: 'evt-telemetry',
            type: TelemetryEvent.type,
            available_at: new Date(nowMs).toISOString(),
          },
          {
            id: 'evt-future',
            type: ScheduledEvent.type,
            available_at: new Date(nowMs + 60_000).toISOString(),
          },
        ],
      },
    },
  ];
}

test('drainCommittedMutationOutbox skips SQL when captured events are only background, telemetry, or future-scheduled', async () => {
  const rawDb = SqlClientImplBunSqlite.open(':memory:');
  await rawDb.connect();
  try {
    await reconcileOutbox(rawDb);
    const nowMs = Date.parse('2026-12-09T00:00:00.000Z');
    const registry = new OutboxConsumerRegistry();
    registry.register({
      id: 'telemetry:event',
      on: TelemetryEvent,
      handler: async () => undefined,
    });
    registry.register({
      id: 'scheduled:future',
      on: ScheduledEvent,
      handler: async () => undefined,
    });
    const tracked = wrapWaveTracker(rawDb);

    await drainCommittedMutationOutbox({
      batch: {
        db: tracked.db,
        auth: {
          actorId: 'alice',
          deviceId: 'dev-1',
          accountId: 'alice',
          isAnon: false,
        },
        mutationIds: ['mut-1'],
        captures: nonDueCaptures(nowMs),
      },
      consumerRegistry: requestOutboxRegistry(registry),
      objectStore: new ObjectStoreImplInMemory(),
      clock: { now: () => nowMs },
      createId: () => 'gen-1',
      pubsub: null,
    });

    expect(tracked.statements).toEqual([]);
    expect(tracked.transactions()).toBe(0);
  } finally {
    await rawDb.disconnect();
  }
});

test('Outbox.send pipelines event and delivery inserts, and drainOutbox skips tx wrap when deliveries are pre-materialized', async () => {
  const rawDb = SqlClientImplBunSqlite.open(':memory:');
  await rawDb.connect();
  try {
    await reconcileOutbox(rawDb);
    const nowMs = Date.parse('2026-12-09T00:00:00.000Z');
    const registry = new OutboxConsumerRegistry();
    const seen: number[] = [];
    registry.register({
      id: 'foreground:work',
      on: ForegroundEvent,
      handler: async (_ctx, event) => {
        seen.push(event.n);
      },
    });
    await syncOutboxSubscriptions(rawDb, {
      registry,
      clock: { now: () => nowMs },
    });

    const tracked = wrapWaveTracker(rawDb);
    await new Outbox({
      tx: tracked.db,
      env: { now: () => new Date(nowMs), createId: () => 'evt-1' },
    }).send({ id: 'evt-1', message: ForegroundEvent({ n: 42 }) });
    expect(tracked.waves()).toBe(1);

    tracked.reset();
    const result = await drainOutbox({
      db: tracked.db,
      clock: { now: () => nowMs },
      createId: () => 'del-1',
      registry,
      eventIds: ['evt-1'],
    });

    expect(result.processed).toBe(1);
    expect(seen).toEqual([42]);
    expect(tracked.transactions()).toBe(1);
    expect(tracked.waves()).toBeLessThanOrEqual(5);
  } finally {
    await rawDb.disconnect();
  }
});
