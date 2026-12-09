import { expect, test } from 'bun:test';
import { drainCommittedMutationOutbox } from '@libs/app-root-server-ts/mutation-outbox';
import { requestOutboxRegistry } from '@libs/app-root-server-ts/outbox-drain';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import {
  defineOutboxConsumer,
  OutboxConsumerRegistry,
} from '@pkgs/outbox-shared-ts/define-consumer';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';

const Telemetry = createMessageNamespace('telemetry', 'save')(
  'recorded',
  (value): value is { id: string } =>
    isPlainRecord(value) && typeof value['id'] === 'string'
);

const Deadline = createMessageNamespace('game', 'save')(
  'deadline',
  (value): value is { gameId: string } =>
    isPlainRecord(value) && typeof value['gameId'] === 'string'
);

const NOW = Date.parse('2026-12-09T00:00:00.000Z');
const AUTH = {
  actorId: 'alice',
  deviceId: 'phone',
  accountId: 'alice',
  isAnon: false,
} as const;

function countDbActivity(inner: SqlClient) {
  let transactions = 0;
  let statements = 0;
  const db: SqlClient = {
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    prepare: (q) => inner.prepare(q),
    query: (q) => {
      statements += 1;
      return inner.query(q);
    },
    run: (q) => {
      statements += 1;
      return inner.run(q);
    },
    transaction: (fn, mode) => {
      transactions += 1;
      return inner.transaction(fn, mode);
    },
  };
  return {
    db,
    counts: () => ({ transactions, statements }),
  };
}

test('a committed mutation with only background or telemetry events opens zero outbox transactions', async () => {
  const raw = SqlClientImplBunSqlite.open(':memory:');
  await raw.connect();
  try {
    await reconcileOutbox(raw);
    const all = new OutboxConsumerRegistry();
    all.register(
      defineOutboxConsumer({
        id: 'telemetry:save',
        on: Telemetry,
        handler: async () => undefined,
      })
    );
    const { db, counts } = countDbActivity(raw);
    await drainCommittedMutationOutbox({
      batch: {
        db,
        auth: AUTH,
        mutationIds: ['m-1'],
        captures: [
          {
            tables: ['outbox_events'],
            ids: { outbox_events: ['evt-1'] },
            images: {
              outbox_events: [
                {
                  id: 'evt-1',
                  type: Telemetry.type,
                  available_at: new Date(NOW).toISOString(),
                },
              ],
            },
          },
        ],
      },
      consumerRegistry: requestOutboxRegistry(all),
      clock: { now: () => NOW },
      createId: () => 'id-1',
      objectStore: new ObjectStoreImplInMemory(),
      pubsub: null,
    });
    expect(counts()).toEqual({ transactions: 0, statements: 0 });
  } finally {
    await raw.disconnect();
  }
});

test('a committed mutation with only future-scheduled outbox events opens zero outbox transactions', async () => {
  const raw = SqlClientImplBunSqlite.open(':memory:');
  await raw.connect();
  try {
    await reconcileOutbox(raw);
    const all = new OutboxConsumerRegistry();
    all.register(
      defineOutboxConsumer({
        id: 'game.deadline',
        on: Deadline,
        handler: async () => undefined,
      })
    );
    const { db, counts } = countDbActivity(raw);
    await drainCommittedMutationOutbox({
      batch: {
        db,
        auth: AUTH,
        mutationIds: ['m-2'],
        captures: [
          {
            tables: ['outbox_events'],
            ids: { outbox_events: ['evt-future'] },
            images: {
              outbox_events: [
                {
                  id: 'evt-future',
                  type: Deadline.type,
                  available_at: new Date(NOW + 5_000).toISOString(),
                },
              ],
            },
          },
        ],
      },
      consumerRegistry: requestOutboxRegistry(all),
      clock: { now: () => NOW },
      createId: () => 'id-2',
      objectStore: new ObjectStoreImplInMemory(),
      pubsub: null,
    });
    expect(counts()).toEqual({ transactions: 0, statements: 0 });
  } finally {
    await raw.disconnect();
  }
});
