import { afterEach, expect, test } from 'bun:test';
import { drainAndNotifyOutbox } from '@libs/app-root-server-ts/outbox-drain';
import { type Meter, type MeterProvider, metrics } from '@opentelemetry/api';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { installSyncPerformance } from '@pkgs/observability-root-shared-ts/metric-contract';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';

afterEach(() => metrics.disable());

const Moved = createMessageNamespace('delivery', 'clock')(
  'moved',
  (value): value is { n: number } =>
    isPlainRecord(value) && typeof value['n'] === 'number'
);

const SERVER_MS = Date.parse('2026-11-30T09:00:00.000Z');

async function deliveryOutcomes(deviceSkewMs: number): Promise<string[]> {
  const outcomes: string[] = [];
  const meter = {
    createCounter: (name: string) => ({
      add: (_: number, attrs: Record<string, string>) => {
        if (
          name === 'sync.work.target' &&
          attrs['app.sync.target']?.startsWith('delivery-')
        )
          outcomes.push(`${attrs['app.sync.target']}:${attrs['app.outcome']}`);
      },
    }),
    createHistogram: () => ({ record: () => {} }),
    createUpDownCounter: () => ({ add: () => {} }),
    createGauge: () => ({ record: () => {} }),
    createObservableGauge: () => ({ addCallback: () => {} }),
  } as unknown as Meter;
  metrics.setGlobalMeterProvider({ getMeter: () => meter } as MeterProvider);
  const clock = { now: () => SERVER_MS };
  const stop = installSyncPerformance(clock.now, {
    cohort: () => 'server',
  });
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  try {
    await reconcileOutbox(db);
    let nextId = 0;
    const createId = () => `generated-${++nextId}`;
    const consumerRegistry = new OutboxConsumerRegistry();
    consumerRegistry.register({
      id: 'pass-on',
      on: Moved,
      handler: async () => undefined,
    });
    // A replayed mutation: `now` is the device's clock, `serverNow` the server's.
    await new Outbox({
      tx: db,
      env: {
        now: () => new Date(SERVER_MS + deviceSkewMs),
        serverNow: () => new Date(clock.now()),
        createId,
      },
    }).send({ id: 'move-1', message: Moved({ n: 1 }) });
    expect(
      await drainAndNotifyOutbox({
        db,
        clock,
        createId,
        consumerRegistry,
        pubsub: null,
        objectStore: new ObjectStoreImplInMemory(),
      })
    ).toBe(1);
    return outcomes;
  } finally {
    stop();
    await db.disconnect();
  }
}

// regression: outbox-delivery-timed-from-device-clock
test('a change passed on at once is good however far the device clock is behind', async () => {
  expect(await deliveryOutcomes(-5_000)).toEqual([
    'delivery-fast:good',
    'delivery-tail:good',
  ]);
});

// regression: outbox-delivery-timed-from-device-clock
test('a change passed on at once is good however far the device clock is ahead', async () => {
  expect(await deliveryOutcomes(5_000)).toEqual([
    'delivery-fast:good',
    'delivery-tail:good',
  ]);
});
