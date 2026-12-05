import { expect, test } from 'bun:test';
import { runScheduledOutboxRound } from '@libs/app-root-server-ts/scheduled-outbox-round';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { createServiceRecorder } from '@pkgs/observability-root-shared-ts/experience-metrics';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { OUTBOX_RECONCILIATION_WINDOW_MS } from '@pkgs/outbox-shared-ts/ensure-deliveries';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import { reconcileOutboxPostgres } from '@pkgs/outbox-shared-ts/reconcile';
import {
  defineRecurringOutboxConsumer,
  ensureRecurringOutboxEvents,
  isOutboxRecurringSlot,
} from '@pkgs/outbox-shared-ts/recurring';
import { SqlClientImplMockingbirdPostgres } from '@pkgs/sql-client-postgres-server-ts/impl-mockingbird-postgres';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { raw, type Sql } from '@pkgs/sql-root-shared-ts/sql';
import { reconcileSyncEnginePostgres } from '@pkgs/sync-engine-shared-ts/reconcile-sync-engine-postgres';

const Ping = createMessageNamespace('outbox', 'scheduled-round')(
  'ping',
  (value): value is { n: number } =>
    isPlainRecord(value) && typeof value['n'] === 'number'
);

function pingRegistry(seen: string[]): OutboxConsumerRegistry {
  const registry = new OutboxConsumerRegistry();
  registry.register({
    id: 'work',
    on: Ping,
    handler: async (_ctx, event) => {
      seen.push(`ping-${event.n}`);
    },
  });
  return registry;
}

function countedService(counted: string[]) {
  return createServiceRecorder((_value, dimensions) => {
    counted.push(
      `${dimensions['app.service.target']}:${dimensions['app.outcome']}`
    );
    return true;
  });
}

async function openScheduledOutbox() {
  const seen: string[] = [];
  let now = Date.parse('2026-11-29T12:00:00.000Z');
  const clock = { now: () => now };
  const db = SqlClientImplMockingbirdPostgres.open({
    seed: 17,
    now: () => new Date(now),
  });
  await db.connect();
  await reconcileOutboxPostgres(db, {
    dbScope: db.dbScope,
    alreadyInTransaction: false,
  });
  await reconcileSyncEnginePostgres(db, {
    dbScope: db.dbScope,
    alreadyInTransaction: false,
  });
  const counted: string[] = [];
  const registry = pingRegistry(seen);
  let nextId = 0;
  const createId = () => `generated-${++nextId}`;
  const env = { now: () => new Date(now), createId };
  return {
    db,
    seen,
    counted,
    env,
    advance: (ms: number) => {
      now += ms;
    },
    send: (tx: SqlTx, id: string, n: number) =>
      new Outbox({ tx, env }).send({ id, message: Ping({ n }) }),
    async sendUnsubscribed(id: string, n: number, createdAt: number) {
      const iso = new Date(createdAt).toISOString();
      await db.run(sql`INSERT INTO outbox_events
        (id, type, payload, available_at, causation_id, created_at, updated_at, deleted_at)
        VALUES (${id}, ${Ping.type}, ${JSON.stringify({ n })}, ${iso}, ${null}, ${iso}, ${iso}, ${null})`);
    },
    round: (client: SqlClient = db) =>
      runScheduledOutboxRound({
        db: client,
        clock,
        createId,
        consumerRegistry: registry,
        objectStore: new ObjectStoreImplInMemory(),
        pubsub: null,
        service: countedService(counted),
      }),
  };
}

const isWrite = (query: Sql<unknown>) =>
  /^\s*(INSERT|UPDATE|DELETE)\b/i.test(query.text);
const readsEvents = (
  query: Sql<unknown>
): query is Sql<Record<string, unknown>> =>
  /^\s*SELECT\b/i.test(query.text) && query.text.includes('outbox_events');

function withConcurrentAppends(
  db: SqlClient,
  append: (tx: SqlTx, n: number) => Promise<void>
) {
  let appends = 0;
  let aborts = 0;
  const client: SqlClient = {
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    query: (query) => db.query(query),
    run: (query) => db.run(query),
    prepare: (query) => db.prepare(query),
    transaction: (fn) =>
      db.transaction(async (tx) => {
        const reads: Sql<Record<string, unknown>>[] = [];
        let wrote = false;
        const result = await fn({
          ...tx,
          query: (query) => {
            if (isWrite(query)) wrote = true;
            if (readsEvents(query)) reads.push(query);
            return tx.query(query);
          },
          run: (query) => {
            if (isWrite(query)) wrote = true;
            if (readsEvents(query)) reads.push(query);
            return tx.run(query);
          },
        });
        if (!wrote || reads.length === 0) return result;
        const before = await Promise.all(reads.map((read) => tx.query(read)));
        await tx.run(raw('SAVEPOINT concurrent_append'));
        await append(tx, ++appends);
        const after = await Promise.all(reads.map((read) => tx.query(read)));
        await tx.run(raw('ROLLBACK TO SAVEPOINT concurrent_append'));
        if (JSON.stringify(before) !== JSON.stringify(after)) {
          aborts += 1;
          throw Object.assign(
            new Error(
              'could not serialize access due to read/write dependencies among transactions'
            ),
            { code: '40001' }
          );
        }
        return result;
      }),
  };
  return { client, aborts: () => aborts };
}

// regression: outbox-scheduled-round-scans-event-history
test('an event appended during a scheduled round does not fail the round', async () => {
  const h = await openScheduledOutbox();
  try {
    await h.round();
    await h.send(h.db, 'saved', 1);
    const raced = withConcurrentAppends(h.db, (tx, n) =>
      h.send(tx, `concurrent-${n}`, 100 + n)
    );
    await h.round(raced.client);
    expect(raced.aborts()).toBe(0);
    expect(h.seen).toEqual(['ping-1']);
  } finally {
    await h.db.disconnect();
  }
});

test('a scheduled round reconciles only events inside the recent window', async () => {
  const h = await openScheduledOutbox();
  try {
    const now = h.env.now().getTime();
    await h.sendUnsubscribed(
      'history',
      1,
      now - OUTBOX_RECONCILIATION_WINDOW_MS - 1
    );
    await h.sendUnsubscribed('recent', 2, now - 60_000);
    await h.round();
    expect(h.seen).toEqual(['ping-2']);
    const deliveries = await h.db.query(
      sql<{ event_id: string }>`SELECT event_id FROM outbox_deliveries`
    );
    expect(deliveries.map((row) => row.event_id)).toEqual(['recent']);
  } finally {
    await h.db.disconnect();
  }
});

test('a scheduled round subscribes its consumers so later events get deliveries as they are written', async () => {
  const h = await openScheduledOutbox();
  try {
    await h.round();
    await h.db.transaction((tx) => h.send(tx, 'written', 3));
    const deliveries = await h.db.query(
      sql<{
        event_id: string;
        consumer_id: string;
      }>`SELECT event_id, consumer_id FROM outbox_deliveries`
    );
    expect(deliveries).toEqual([{ event_id: 'written', consumer_id: 'work' }]);
    h.advance(1);
    await h.round();
    expect(h.seen).toEqual(['ping-3']);
  } finally {
    await h.db.disconnect();
  }
});

test('a scheduled round checks each settled confirmed change once', async () => {
  const h = await openScheduledOutbox();
  try {
    const confirm = async (mutation: string, seq: number, logged: number) => {
      const at = h.env.now().toISOString();
      await h.db.run(sql`
        INSERT INTO sync_engine_mutations_applied (id, mutation_id, client_id, seq, status, created_at, updated_at, deleted_at)
        VALUES (${`applied:${mutation}`}, ${mutation}, ${'phone'}, ${seq}, ${'applied'}, ${at}, ${at}, ${null})
      `);
      for (let n = 0; n < logged; n++)
        await h.db.run(sql`
          INSERT INTO sync_engine_observability_events (id, event_name, user_id, mutation_id, created_at, updated_at, deleted_at)
          VALUES (${`${mutation}-${n}`}, ${'app.mutation.persisted'}, ${'alice'}, ${mutation}, ${at}, ${at}, ${null})
        `);
    };
    await confirm('kept', 1, 1);
    h.advance(1_000);
    await confirm('lost', 2, 0);
    h.advance(6 * 60_000);
    await h.round();
    h.advance(60_000);
    await h.round();
    expect(h.counted.filter((c) => c.startsWith('change-kept'))).toEqual([
      'change-kept-exactly:good',
      'change-kept-exactly:bad',
    ]);
  } finally {
    await h.db.disconnect();
  }
});

const Tick = createMessageNamespace('outbox', 'scheduled-round')(
  'tick',
  isOutboxRecurringSlot
);

test('a recurring consumer runs once in each of its periods, however often rounds run', async () => {
  const h = await openScheduledOutbox();
  try {
    const slots: number[] = [];
    const registry = new OutboxConsumerRegistry();
    registry.register(
      defineRecurringOutboxConsumer({
        id: 'tick',
        on: Tick,
        everyMs: 10 * 60_000,
        handler: async (_ctx, slot) => {
          slots.push(slot.slotMs);
        },
      })
    );
    const round = () =>
      runScheduledOutboxRound({
        db: h.db,
        clock: { now: () => h.env.now().getTime() },
        createId: h.env.createId,
        consumerRegistry: registry,
        objectStore: new ObjectStoreImplInMemory(),
        pubsub: null,
      });
    const start = h.env.now().getTime();
    await round();
    h.advance(60_000);
    await round();
    await ensureRecurringOutboxEvents(h.db, {
      clock: { now: () => h.env.now().getTime() },
      registry,
    });
    await round();
    h.advance(10 * 60_000);
    await round();
    expect(slots).toEqual([start, start + 10 * 60_000]);
  } finally {
    await h.db.disconnect();
  }
});
