import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import {
  OUTBOX_COALESCE_MS,
  OUTBOX_MAX_BATCHES,
  OUTBOX_SLICE_BATCHES,
  OUTBOX_SLICE_GAP_MS,
  TelemetryOutbox,
} from '@pkgs/observability-runtime-shared-ts/telemetry-outbox';

class CountingStore extends ObjectStoreImplInMemory {
  listings = 0;

  override listKeys(prefix?: string): Promise<readonly string[]> {
    this.listings += 1;
    return super.listKeys(prefix);
  }
}

function setup(status = 200) {
  const time = createHarnessClock();
  const store = new CountingStore();
  let nextId = 0;
  const sent: string[] = [];
  const options = {
    ...time,
    store,
    createId: () => String(++nextId).padStart(6, '0'),
    endpoints: {
      traces: 'https://app.test/traces',
      logs: 'https://app.test/logs',
    },
    http: {
      async fetch(_input: RequestInfo | URL, init?: RequestInit) {
        sent.push(String(init?.body));
        return new Response('{}', { status });
      },
    },
  };
  const outbox = new TelemetryOutbox(options);
  const record = async (count: number) => {
    for (let index = 0; index < count; index++)
      await outbox.http.fetch(options.endpoints.traces, {
        method: 'POST',
        body: `{"n":${index}}`,
      });
  };
  const advance = async (ms: number) => {
    time.clock.advance(ms);
    await outbox.idle();
  };
  return { outbox, store, sent, record, advance };
}

test('recording batches never lists the store again after the first drain', async () => {
  const s = setup();
  s.outbox.start();
  await s.advance(OUTBOX_COALESCE_MS);
  await s.record(40);
  for (let turn = 0; turn < 10; turn++)
    await s.advance(OUTBOX_COALESCE_MS + OUTBOX_SLICE_GAP_MS);
  expect(s.sent).toHaveLength(40);
  expect(s.store.listings).toBe(1);
  expect(await s.store.listKeys()).toHaveLength(0);
  s.outbox.stop();
});

test('batches recorded close together are delivered by one coalesced drain', async () => {
  const s = setup();
  await s.record(5);
  expect(s.sent).toHaveLength(0);
  await s.advance(OUTBOX_COALESCE_MS - 1);
  expect(s.sent).toHaveLength(0);
  await s.advance(1);
  expect(s.sent).toHaveLength(5);
  expect(s.outbox.queuedCount()).toBe(0);
  s.outbox.stop();
});

test('a backlog is delivered in bounded slices separated by timer gaps', async () => {
  const s = setup();
  await s.record(OUTBOX_SLICE_BATCHES * 2 + 1);
  await s.advance(OUTBOX_COALESCE_MS);
  expect(s.sent).toHaveLength(OUTBOX_SLICE_BATCHES);
  await s.advance(OUTBOX_SLICE_GAP_MS);
  expect(s.sent).toHaveLength(OUTBOX_SLICE_BATCHES * 2);
  await s.advance(OUTBOX_SLICE_GAP_MS);
  expect(s.sent).toHaveLength(OUTBOX_SLICE_BATCHES * 2 + 1);
  s.outbox.stop();
});

test('the outbox keeps at most its bound, dropping the oldest batches', async () => {
  const s = setup(503);
  await s.record(OUTBOX_MAX_BATCHES + 3);
  const keys = await s.store.listKeys();
  expect(keys).toHaveLength(OUTBOX_MAX_BATCHES);
  expect(keys[0]).toEndWith('-000004.json');
  expect(s.outbox.queuedCount()).toBe(OUTBOX_MAX_BATCHES);
  s.outbox.stop();
});

test('a malformed stored batch is discarded instead of blocking the queue', async () => {
  const s = setup();
  await s.store.put(
    '0-broken.json',
    new TextEncoder().encode('not json'),
    'application/json'
  );
  await s.record(1);
  await s.outbox.flush();
  expect(s.sent).toEqual(['{"n":0}']);
  expect(await s.store.listKeys()).toHaveLength(0);
  s.outbox.stop();
});
