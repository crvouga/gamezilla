import { expect, test } from 'bun:test';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';

const ns = createMessageNamespace('outbox', 'exhaustion');
const Ping = ns(
  'ping',
  (value): value is { n: number } =>
    isPlainRecord(value) && typeof value['n'] === 'number'
);

test('a delivery parked after its last attempt is reported by the drain', async () => {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  await reconcileOutbox(db);
  let now = Date.parse('2026-10-01T00:00:00.000Z');
  const clock = { now: () => now };
  const createId = () => 'event-1';
  const registry = new OutboxConsumerRegistry();
  registry.register({
    id: 'always-fails',
    on: Ping,
    retryPolicy: { maxAttempts: 2, backoffMs: [1_000] },
    handler: async () => {
      throw new Error('provider down');
    },
  });
  await new Outbox({
    tx: db,
    env: { now: () => new Date(now), createId },
  }).send({ id: 'event-1', message: Ping({ n: 1 }) });

  const first = await drainOutbox({ db, clock, createId, registry });
  expect(first).toMatchObject({ processed: 0, exhausted: 0 });

  now += 1_000;
  const last = await drainOutbox({ db, clock, createId, registry });
  expect(last).toMatchObject({ processed: 0, exhausted: 1 });

  now += 1_000;
  const parked = await drainOutbox({ db, clock, createId, registry });
  expect(parked).toMatchObject({ processed: 0, exhausted: 0 });
  await db.disconnect();
});

test('a payload no consumer can read is parked at once and reported', async () => {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  await reconcileOutbox(db);
  const now = Date.parse('2026-10-01T00:00:00.000Z');
  const clock = { now: () => now };
  const createId = () => 'event-2';
  const registry = new OutboxConsumerRegistry();
  registry.register({ id: 'reader', on: Ping, handler: async () => {} });
  await new Outbox({
    tx: db,
    env: { now: () => new Date(now), createId },
  }).send({
    id: 'event-2',
    message: { type: Ping({ n: 2 }).type, payload: { n: 'two' } },
  });

  const result = await drainOutbox({ db, clock, createId, registry });
  expect(result).toMatchObject({ processed: 0, exhausted: 1 });
  await db.disconnect();
});

// regression: outbox-exhausted-obligation-dropped
test('a delivery that used up its attempts runs again once its consumer recovers', async () => {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  await reconcileOutbox(db);
  let now = Date.parse('2026-10-01T00:00:00.000Z');
  const clock = { now: () => now };
  const createId = () => 'event-3';
  let providerUp = false;
  const registry = new OutboxConsumerRegistry();
  registry.register({
    id: 'recovers-later',
    on: Ping,
    retryPolicy: { maxAttempts: 2, backoffMs: [1_000] },
    handler: async () => {
      if (!providerUp) throw new Error('provider down');
    },
  });
  await new Outbox({
    tx: db,
    env: { now: () => new Date(now), createId },
  }).send({ id: 'event-3', message: Ping({ n: 3 }) });

  await drainOutbox({ db, clock, createId, registry });
  now += 1_000;
  const exhausted = await drainOutbox({ db, clock, createId, registry });
  expect(exhausted).toMatchObject({ processed: 0, exhausted: 1 });

  providerUp = true;
  now += 59 * 60_000;
  const tooSoon = await drainOutbox({ db, clock, createId, registry });
  expect(tooSoon).toMatchObject({ processed: 0, exhausted: 0 });

  now += 60_000;
  const recovered = await drainOutbox({ db, clock, createId, registry });
  expect(recovered).toMatchObject({ processed: 1, exhausted: 0 });
  await db.disconnect();
});
