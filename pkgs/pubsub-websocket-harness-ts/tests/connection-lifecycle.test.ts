import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createNoopLogger, type Logger } from '@pkgs/logger-shared-ts/logger';
import { createWebSocketPubSub } from '@pkgs/pubsub-websocket-shared-ts/create-websocket-pubsub';
import type {
  OpenSocket,
  SocketHandlers,
} from '@pkgs/pubsub-websocket-shared-ts/socket';
import { encodeFrame } from '@pkgs/pubsub-websocket-shared-ts/wire';
import { loopbackHub } from './loopback-hub';

async function settle(): Promise<void> {
  for (let turn = 0; turn < 64; turn++) await Promise.resolve();
}

/** A hub that answers only when the test says so. */
function manualHub() {
  const sockets: { handlers: SocketHandlers; sent: string[] }[] = [];
  const openSocket: OpenSocket = (_url, handlers) => {
    const socket = { handlers, sent: [] as string[] };
    sockets.push(socket);
    return { send: (raw) => socket.sent.push(raw), close: () => undefined };
  };
  return { sockets, openSocket };
}

// regression: mqtt-snapshot-before-suback-loses-push
test('connected is announced only once the hub has accepted every subscription', async () => {
  const hub = manualHub();
  const pubsub = createWebSocketPubSub({
    url: 'ws://app.example/api/pubsub',
    credentials: async () => ({}),
    openSocket: hub.openSocket,
    timers: createHarnessClock().timers,
    random: () => 0,
    logger: createNoopLogger(),
  });
  let server = 'waiting';
  let screen = '';
  pubsub.onStatus((status) => {
    if (status === 'connected') screen = server;
  });
  try {
    await settle();
    const socket = hub.sockets[0];
    if (socket === undefined) throw new Error('no socket opened');
    pubsub.subscribe('room:space', () => {
      screen = server;
    });
    socket.handlers.onMessage(encodeFrame({ op: 'grants', topics: null }));
    expect(socket.sent).toEqual([
      encodeFrame({ op: 'sub', topic: 'room:space' }),
    ]);
    expect(pubsub.status()).toBe('connecting');
    // The hub cannot deliver this change to a subscription it has not stored.
    server = 'matched';
    socket.handlers.onMessage(
      encodeFrame({ op: 'suback', topic: 'room:space' })
    );
    expect(screen).toBe('matched');
    expect(pubsub.status()).toBe('connected');
  } finally {
    pubsub.close();
  }
});

// regression: mqtt-refusal-warned-once-per-topic
test('a refused batch of topics warns once per attempt, not once per topic', async () => {
  const warnings: string[] = [];
  const logger: Logger = {
    ...createNoopLogger(),
    warn: (message) => {
      warnings.push(message);
    },
  };
  const hub = manualHub();
  const pubsub = createWebSocketPubSub({
    url: 'ws://app.example/api/pubsub',
    credentials: async () => ({}),
    openSocket: hub.openSocket,
    timers: createHarnessClock().timers,
    random: () => 0,
    logger,
  });
  try {
    await settle();
    const socket = hub.sockets[0];
    if (socket === undefined) throw new Error('no socket opened');
    for (let room = 0; room < 33; room++) {
      pubsub.subscribe(`room:space-${String(room)}`, () => {});
    }
    socket.handlers.onMessage(encodeFrame({ op: 'grants', topics: null }));
    for (let room = 0; room < 33; room++) {
      socket.handlers.onMessage(
        encodeFrame({ op: 'refused', topic: `room:space-${String(room)}` })
      );
    }
    expect(warnings).toEqual(['subscription refused; reconnecting']);
  } finally {
    pubsub.close();
  }
});

test('a connection that ends before it is admitted renews its credentials', async () => {
  const hub = manualHub();
  const clock = createHarnessClock();
  const asked: boolean[] = [];
  const pubsub = createWebSocketPubSub({
    url: 'ws://app.example/api/pubsub',
    credentials: async (fresh) => {
      asked.push(fresh);
      return { token: fresh ? 'renewed' : 'cached' };
    },
    openSocket: hub.openSocket,
    timers: clock.timers,
    random: () => 0,
    logger: createNoopLogger(),
  });
  try {
    await settle();
    // Refused at the door (an expired session): closed, never admitted.
    hub.sockets[0]?.handlers.onClose();
    clock.clock.advance(1);
    await settle();
    expect(asked).toEqual([false, true]);
    hub.sockets[1]?.handlers.onMessage(
      encodeFrame({ op: 'grants', topics: [] })
    );
    expect(pubsub.status()).toBe('connected');
    // Admitted, then dropped by the network: the session is still good.
    hub.sockets[1]?.handlers.onClose();
    clock.clock.advance(1);
    await settle();
    expect(asked).toEqual([false, true, false]);
  } finally {
    pubsub.close();
  }
});

test('a path that stops answering keepalives is replaced', async () => {
  const clock = createHarnessClock();
  const loop = loopbackHub(createNoopLogger(), { answerPings: false });
  const statuses: string[] = [];
  const pubsub = createWebSocketPubSub({
    url: 'ws://app.example/api/pubsub',
    credentials: async () => ({}),
    openSocket: loop.openSocket,
    timers: clock.timers,
    random: () => 0,
    logger: createNoopLogger(),
    keepaliveMs: 1_000,
  });
  pubsub.onStatus((status) => statuses.push(status));
  try {
    await settle();
    expect(pubsub.status()).toBe('connected');
    clock.clock.advance(1_000);
    await settle();
    expect(loop.urls.length).toBe(1);
    clock.clock.advance(1_000);
    await settle();
    expect(statuses).toContain('down');
    clock.clock.advance(1);
    await settle();
    expect(loop.urls.length).toBe(2);
    expect(pubsub.status()).toBe('connected');
  } finally {
    pubsub.close();
  }
});

test('credentials travel as query parameters on the hub address', async () => {
  const loop = loopbackHub(createNoopLogger());
  const pubsub = createWebSocketPubSub({
    url: 'wss://app.example/api/pubsub',
    credentials: async () => ({ token: 't0k', anonId: 'device-1' }),
    openSocket: loop.openSocket,
    timers: createHarnessClock().timers,
    random: () => 0,
    logger: createNoopLogger(),
  });
  try {
    await settle();
    expect(loop.urls).toEqual([
      'wss://app.example/api/pubsub?token=t0k&anonId=device-1',
    ]);
  } finally {
    pubsub.close();
  }
});
