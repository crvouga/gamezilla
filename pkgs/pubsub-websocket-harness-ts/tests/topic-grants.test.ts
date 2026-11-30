import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createNoopLogger, type Logger } from '@pkgs/logger-shared-ts/logger';
import { createWebSocketPubSub } from '@pkgs/pubsub-websocket-shared-ts/create-websocket-pubsub';
import { loopbackHub } from './loopback-hub';

async function settle(): Promise<void> {
  for (let turn = 0; turn < 64; turn++) await Promise.resolve();
}

/**
 * A connection whose n-th attempt is granted `grants[n]` (the last
 * repeats), as the gateway would decide them from the rows at that moment.
 */
function connection(grants: readonly (readonly string[])[], logger?: Logger) {
  const clock = createHarnessClock();
  const loop = loopbackHub(createNoopLogger());
  let attempts = 0;
  const pubsub = createWebSocketPubSub({
    url: 'wss://app.example/api/pubsub',
    credentials: async () => {
      attempts += 1;
      const granted = grants[Math.min(attempts, grants.length) - 1] ?? [];
      return { grants: granted.join(',') };
    },
    openSocket: loop.openSocket,
    timers: clock.timers,
    random: () => 0,
    logger: logger ?? createNoopLogger(),
  });
  return { pubsub, loop, clock, attempts: () => attempts };
}

async function later(c: ReturnType<typeof connection>, ms: number) {
  for (let step = 0; step < 10; step++) {
    c.clock.clock.advance(ms / 10);
    await settle();
  }
}

// regression: one-refused-room-ends-realtime
test('a held room the grants leave out stays out, and every other topic stays live', async () => {
  const debug: unknown[] = [];
  const logger: Logger = {
    ...createNoopLogger(),
    debug: (message, fields) => {
      debug.push([message, fields]);
    },
  };
  const c = connection([['user:me', 'room:live']], logger);
  try {
    const received: unknown[] = [];
    c.pubsub.subscribe('user:me', () => {});
    c.pubsub.subscribe('room:gone', () => {});
    c.pubsub.subscribe('room:live', (data) => received.push(data));
    await settle();
    await later(c, 60_000);
    // Wanted before the first connection opened? No: after. One fresh
    // answer, then no more asking.
    expect(c.attempts()).toBe(2);
    expect(c.pubsub.status()).toBe('connected');
    await c.loop.hub.publish('room:live', '{"revision":1}');
    await settle();
    expect(received).toEqual([{ revision: 1 }]);
    expect(debug).toEqual([
      ['topics not granted; left out', { topics: ['room:gone'] }],
    ]);
  } finally {
    c.pubsub.close();
  }
});

// regression: mqtt-stale-topic-authorization
test('a room joined after connecting asks for one fresh connection and is delivered', async () => {
  const c = connection([['user:me'], ['user:me', 'room:joined']]);
  try {
    c.pubsub.subscribe('user:me', () => {});
    await settle();
    expect(c.pubsub.status()).toBe('connected');
    const received: unknown[] = [];
    c.pubsub.subscribe('room:joined', (data) => received.push(data));
    expect(c.pubsub.status()).toBe('connecting');
    await later(c, 1_000);
    expect(c.attempts()).toBe(2);
    expect(c.pubsub.status()).toBe('connected');
    await c.loop.hub.publish('room:joined', '{"revision":2}');
    await settle();
    expect(received).toEqual([{ revision: 2 }]);
    expect(c.loop.connections()).toBe(1);
  } finally {
    c.pubsub.close();
  }
});

// regression: mqtt-ungranted-publish-drops-session
test('a publish the grants do not name fails alone and the connection stays up', async () => {
  const c = connection([['user:me']]);
  try {
    const received: unknown[] = [];
    c.pubsub.subscribe('user:me', (data) => received.push(data));
    await settle();
    await expect(c.pubsub.publish('room:other', {})).rejects.toThrow(
      'not granted'
    );
    await c.pubsub.publish('user:me', { still: 'live' });
    await settle();
    expect(received).toEqual([{ still: 'live' }]);
    expect(c.attempts()).toBe(1);
  } finally {
    c.pubsub.close();
  }
});

// regression: mqtt-ungranted-topic-reconnect-loop
test('a topic never granted backs reconnects off instead of retrying at the shortest delay', async () => {
  const clock = createHarnessClock();
  const loop = loopbackHub(createNoopLogger());
  let attempts = 0;
  const pubsub = createWebSocketPubSub({
    url: 'wss://app.example/api/pubsub',
    credentials: async () => {
      attempts += 1;
      return { grants: 'user:me' };
    },
    openSocket: loop.openSocket,
    timers: clock.timers,
    random: () => 0.999,
    logger: createNoopLogger(),
  });
  try {
    await settle();
    // Wanted after connecting: one fresh answer…
    pubsub.subscribe('system:never-granted', () => {});
    clock.clock.advance(499);
    await settle();
    expect(attempts).toBe(2);
    // …which said no, so it is left out and nothing reconnects again.
    clock.clock.advance(60_000);
    await settle();
    expect(attempts).toBe(2);
    expect(pubsub.status()).toBe('connected');
  } finally {
    pubsub.close();
  }
});
