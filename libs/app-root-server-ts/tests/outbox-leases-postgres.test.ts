import { expect, test } from 'bun:test';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { OUTBOX_DELIVERY_LEASE_MS } from '@pkgs/outbox-shared-ts/delivery-claim';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import { runOutboxDrainRound } from '@pkgs/outbox-shared-ts/drain-round';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import { reconcileOutboxPostgres } from '@pkgs/outbox-shared-ts/reconcile';
import { SqlClientImplMockingbirdPostgres } from '@pkgs/sql-client-postgres-server-ts/impl-mockingbird-postgres';

const Ping = createMessageNamespace('outbox', 'postgres-leases')(
  'ping',
  (value): value is { n: number } =>
    isPlainRecord(value) && typeof value['n'] === 'number'
);

async function openPostgresOutbox() {
  let now = Date.parse('2026-10-01T00:00:00.000Z');
  const clock = { now: () => now };
  const db = SqlClientImplMockingbirdPostgres.open({
    seed: 11,
    now: () => new Date(now),
  });
  await db.connect();
  await reconcileOutboxPostgres(db, {
    dbScope: db.dbScope,
    alreadyInTransaction: false,
  });
  const registry = new OutboxConsumerRegistry();
  const seen: number[] = [];
  registry.register({
    id: 'work',
    on: Ping,
    handler: async (_ctx, event) => {
      seen.push(event.n);
    },
  });
  let nextId = 0;
  const deps = {
    db,
    clock,
    registry,
    createId: () => `generated-${++nextId}`,
  };
  const outbox = new Outbox({
    tx: db,
    env: { now: () => new Date(now), createId: deps.createId },
  });
  return {
    db,
    deps,
    seen,
    advance: (ms: number) => {
      now += ms;
    },
    send: (id: string, n: number) =>
      outbox.send({ id, message: Ping({ n }), availableAt: new Date(now - n) }),
  };
}

test('PostgreSQL leases claimed deliveries to the drain that claimed them', async () => {
  const h = await openPostgresOutbox();
  try {
    await h.send('first', 2);
    await h.send('second', 1);
    let overlapping: number | undefined;
    const running = await drainOutbox({
      ...h.deps,
      observePhase: async (phase, run) => {
        if (phase === 'outbox-commit' && overlapping === undefined)
          overlapping = (await drainOutbox(h.deps)).processed;
        return run();
      },
    });
    expect(overlapping).toBe(0);
    expect(running.processed).toBe(2);
    expect(h.seen).toEqual([2, 1]);
    h.advance(OUTBOX_DELIVERY_LEASE_MS);
    expect((await drainOutbox(h.deps)).processed).toBe(0);
  } finally {
    await h.db.disconnect();
  }
});

test('PostgreSQL holds the drain schedule for one round at a time', async () => {
  const h = await openPostgresOutbox();
  try {
    const first = await runOutboxDrainRound(h.deps, async () =>
      runOutboxDrainRound(h.deps, async () => 'overlapping')
    );
    expect(first).toEqual({ ran: true, value: { ran: false } });
    expect(await runOutboxDrainRound(h.deps, async () => 'next')).toEqual({
      ran: true,
      value: 'next',
    });
  } finally {
    await h.db.disconnect();
  }
});
