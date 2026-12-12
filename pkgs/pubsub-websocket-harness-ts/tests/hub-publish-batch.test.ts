import { expect, test } from 'bun:test';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import {
  createHubDurableObjectClass,
  type HubDurableObjectState,
} from '@pkgs/pubsub-websocket-server-ts/durable-object-hub';
import { createHubHost } from '@pkgs/pubsub-websocket-server-ts/hub-host';
import {
  createHubPublisher,
  type HubNamespace,
} from '@pkgs/pubsub-websocket-server-ts/hub-publisher';
import { encodeFrame } from '@pkgs/pubsub-websocket-shared-ts/wire';

function createMemoryHubState(): HubDurableObjectState {
  const map = new Map<string, unknown>();
  return {
    storage: {
      get: async (key) => map.get(key),
      put: async (entries) => {
        for (const [k, v] of Object.entries(entries)) map.set(k, v);
      },
      delete: async (keys) => {
        let count = 0;
        for (const k of keys) {
          if (map.delete(k)) count += 1;
        }
        return count;
      },
      list: async ({ prefix }) => {
        const out = new Map<string, unknown>();
        for (const [k, v] of map) {
          if (k.startsWith(prefix)) out.set(k, v);
        }
        return out;
      },
    },
    acceptWebSocket: () => undefined,
    getWebSockets: () => [],
  };
}

test('createHubPublisher batches multi-topic publishes into a single Durable Object fetch', async () => {
  const HubClass = createHubDurableObjectClass({
    createId: () => 'conn-1',
    logger: createLogger({ name: 'test-hub', now: () => 0 }),
  });
  const hub = new HubClass(createMemoryHubState());
  let fetchCount = 0;
  const namespace: HubNamespace = {
    idFromName: (name) => ({ name }),
    get: () => ({
      fetch: async (request) => {
        fetchCount += 1;
        return hub.fetch(request);
      },
    }),
  };
  const pubsub = createHubPublisher(namespace);
  expect(pubsub.publishBatch).toBeDefined();
  await pubsub.publishBatch?.([
    { topic: 'user:alice', data: { pushSeq: '1' } },
    { topic: 'user:bob', data: { pushSeq: '2' } },
    { topic: 'room:space-1', data: { pushSeq: '3' } },
    { topic: 'room:space-2', data: { pushSeq: '4' } },
  ]);
  expect(fetchCount).toBe(1);
});

test('the local hub host delivers a batched publish to every listening topic', async () => {
  let ids = 0;
  const host = createHubHost({
    createId: () => `conn-${String(++ids)}`,
    logger: createLogger({ name: 'test-local-hub', now: () => 0 }),
    upgradeHeader: 'x-test-upgrade',
  });
  const heard: string[] = [];
  const listener = host.service();
  await host.open(listener, {
    send: (raw) => heard.push(raw),
    close: () => undefined,
  });
  await host.message(
    listener,
    encodeFrame({ op: 'sub', topic: 'room:space-1' }),
    { send: (raw) => heard.push(raw), close: () => undefined }
  );
  const pubsub = createHubPublisher(host.namespace);
  await pubsub.publishBatch?.([
    { topic: 'user:alice', data: { pushSeq: '1' } },
    { topic: 'room:space-1', data: { pushSeq: '2' } },
  ]);
  expect(heard).toContain(
    encodeFrame({
      op: 'msg',
      topic: 'room:space-1',
      data: JSON.stringify({ pushSeq: '2' }),
    })
  );
});
