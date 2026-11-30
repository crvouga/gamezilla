import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { createWebSocketPubSub } from '@pkgs/pubsub-root-shared-ts/create-websocket-pubsub';

class TestSocket extends EventTarget {
  readyState: WebSocket['readyState'] = 0;
  readonly sent: string[] = [];
  send(data: string | ArrayBufferLike | Blob | ArrayBufferView): void {
    this.sent.push(String(data));
  }
  open(): void {
    this.readyState = 1;
    this.dispatchEvent(new Event('open'));
  }
  close(): void {
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }
  deliver(data: string): void {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
}

async function flush(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

function fixture() {
  const harness = createHarnessClock();
  const sockets: TestSocket[] = [];
  const addresses: string[] = [];
  const pubsub = createWebSocketPubSub({
    url: 'wss://app.test/api/pubsub/connect',
    auth: async () => ({
      password: 'signed-token',
      topics: ['user:one', 'room:one'],
    }),
    timers: harness.timers,
    random: () => 0.5,
    logger: createNoopLogger(),
    connect: (url, protocols) => {
      expect(protocols).toEqual(['pubsub', 'auth.signed-token']);
      const socket = new TestSocket();
      addresses.push(url);
      sockets.push(socket);
      return socket;
    },
  });
  return { ...harness, sockets, addresses, pubsub };
}

test('one transport subscription serves every handler, contains malformed messages, and publishes JSON', async () => {
  const f = fixture();
  const seen: unknown[] = [];
  const first = f.pubsub.subscribe('room:one', (data) => {
    seen.push(data);
  });
  const second = f.pubsub.subscribe('room:one', () => {
    throw new Error('handler');
  });
  await flush();
  expect(f.sockets).toHaveLength(1);
  expect(new URL(f.addresses[0]!).searchParams.get('topic')).toBe('room:one');
  expect(f.addresses[0]).not.toContain('signed-token');
  expect(f.pubsub.status()).toBe('connecting');
  f.sockets[0]!.open();
  await flush();
  expect(f.pubsub.status()).toBe('connected');
  f.sockets[0]!.deliver('{"ok":true}');
  f.sockets[0]!.deliver('invalid-json');
  expect(seen).toEqual([{ ok: true }]);
  await f.pubsub.publish('room:one', { value: 2 });
  expect(f.sockets[0]!.sent).toEqual(['{"value":2}']);
  first();
  expect(f.sockets[0]!.readyState).toBe(1);
  second();
  expect(f.sockets[0]!.readyState).toBe(3);
  f.pubsub.close();
});

test('a refused topic leaves other connections up and reconnect fetches fresh credentials', async () => {
  const f = fixture();
  f.pubsub.subscribe('user:one', () => undefined);
  f.pubsub.subscribe('user:two', () => undefined);
  await flush();
  expect(f.sockets).toHaveLength(1);
  f.sockets[0]!.open();
  await flush();
  expect(f.pubsub.status()).toBe('connected');
  await expect(f.pubsub.publish('user:two', {})).rejects.toThrow();
  f.sockets[0]!.close();
  expect(f.pubsub.status()).toBe('connecting');
  f.clock.set(250);
  await flush();
  expect(f.sockets).toHaveLength(2);
  f.sockets[1]!.open();
  await flush();
  expect(f.pubsub.status()).toBe('connected');
  f.pubsub.close();
  expect(f.pubsub.status()).toBe('down');
  f.clock.set(30_000);
  await flush();
  expect(f.sockets).toHaveLength(2);
  expect(() => f.pubsub.subscribe('room:one', () => undefined)).toThrow();
  await expect(f.pubsub.publish('room:one', {})).rejects.toThrow();
});
