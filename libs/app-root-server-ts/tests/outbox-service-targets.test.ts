import { expect, test } from 'bun:test';
import { drainAndNotifyOutbox } from '@libs/app-root-server-ts/outbox-drain';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { createServiceRecorder } from '@pkgs/observability-root-shared-ts/experience-metrics';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import type { OutboxConsumerDef } from '@pkgs/outbox-shared-ts/types';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';

const Ping = createMessageNamespace('outbox', 'service-targets')(
  'ping',
  (value): value is { n: number } =>
    isPlainRecord(value) && typeof value['n'] === 'number'
);

const DUE = Date.parse('2026-10-01T00:00:00.000Z');

/** Drain one event that fell due at `DUE`, `elapsedMs` later; list what was counted. */
async function drainOnce(
  consumer: Omit<OutboxConsumerDef<{ n: number }>, 'on'>,
  elapsedMs: number
): Promise<string[]> {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  try {
    await reconcileOutbox(db);
    await db.run(
      raw(
        'CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT, active INTEGER, created_at TEXT, updated_at TEXT, deleted_at TEXT)'
      )
    );
    const counted: string[] = [];
    const consumerRegistry = new OutboxConsumerRegistry();
    consumerRegistry.register({ ...consumer, on: Ping });
    const createId = () => 'event-1';
    await new Outbox({
      tx: db,
      env: { now: () => new Date(DUE), createId },
    }).send({ id: 'event-1', message: Ping({ n: 1 }) });
    await drainAndNotifyOutbox({
      db,
      clock: { now: () => DUE + elapsedMs },
      createId,
      consumerRegistry,
      objectStore: new ObjectStoreImplInMemory(),
      pubsub: null,
      service: createServiceRecorder((_value, dimensions) => {
        counted.push(
          `${dimensions['app.service.target']}:${dimensions['app.outcome']}`
        );
        return true;
      }),
    });
    return counted;
  } finally {
    await db.disconnect();
  }
}

const noticeFor = (users: readonly string[]) => ({
  id: 'notices',
  handler: async (ctx: Parameters<OutboxConsumerDef['handler']>[0]) => {
    for (const user of users)
      await ctx.tx.run(
        sql`INSERT INTO notifications (id, user_id, active) VALUES (${`notice-${user}`}, ${user}, ${1})`
      );
    await ctx.tx.run(
      sql`INSERT INTO notifications (id, user_id, active) VALUES (${'taken-back'}, ${'carol'}, ${0})`
    );
  },
});

test('work claimed within a minute of being ready, delivered, counts as good', async () => {
  expect(
    await drainOnce({ id: 'quiet', handler: async () => undefined }, 30_000)
  ).toEqual(['queued-work-starts:good', 'delivery-not-given-up:good']);
});

test('work that waited past a minute before the drain claimed it counts as bad', async () => {
  expect(
    await drainOnce({ id: 'quiet', handler: async () => undefined }, 61_000)
  ).toEqual(['queued-work-starts:bad', 'delivery-not-given-up:good']);
});

test('a delivery given up after its last attempt counts as not delivered', async () => {
  expect(
    await drainOnce(
      {
        id: 'always-fails',
        retryPolicy: { maxAttempts: 1, backoffMs: [1_000] },
        handler: async () => {
          throw new Error('provider down');
        },
      },
      0
    )
  ).toEqual(['queued-work-starts:good', 'delivery-not-given-up:bad']);
});

test('a delivery that will be retried is not judged yet', async () => {
  expect(
    await drainOnce(
      {
        id: 'fails-once',
        handler: async () => {
          throw new Error('provider down');
        },
      },
      0
    )
  ).toEqual(['queued-work-starts:good']);
});

test('each notice shown to a person counts from when it fell due; one taken back does not', async () => {
  expect(await drainOnce(noticeFor(['alice', 'bob']), 45_000)).toEqual([
    'queued-work-starts:good',
    'notice-delivered:good',
    'notice-delivered:good',
    'delivery-not-given-up:good',
  ]);
});

test('a notice handed over more than a minute after it fell due counts as bad', async () => {
  expect(await drainOnce(noticeFor(['alice']), 90_000)).toEqual([
    'queued-work-starts:bad',
    'notice-delivered:bad',
    'delivery-not-given-up:good',
  ]);
});
