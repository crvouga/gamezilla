// @io-wall-ok network
import { expect, test } from 'bun:test';
import net from 'node:net';
import { startLoadBalancer } from './load-balancer';

test('room sockets forward their first command and receive the reply', async () => {
  // regression: local-room-upgrade-target-race
  const backend = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(request, server) {
      if (server.upgrade(request)) return;
      return new Response(null, { status: 400 });
    },
    websocket: {
      message(socket, message) {
        socket.send(message);
      },
    },
  });
  const balancer = startLoadBalancer({
    port: 0,
    backends: [{ id: 'room', origin: backend.url.origin }],
  });
  const socket = new WebSocket(
    `${balancer.origin.replace('http:', 'ws:')}/api/room?topic=space:test`
  );
  try {
    const reply = new Promise<string>((resolve, reject) => {
      socket.addEventListener('open', () => socket.send('first-command'));
      socket.addEventListener('message', (event) =>
        resolve(String(event.data))
      );
      socket.addEventListener('close', () =>
        reject(new Error('Room closed before replying'))
      );
      socket.addEventListener('error', () =>
        reject(new Error('Room connection failed'))
      );
    });
    expect(await reply).toBe('first-command');
  } finally {
    socket.close();
    await balancer.stop();
    await backend.stop(true);
  }
});

test('a backend that resets the connection is a bad gateway, not a failed run', async () => {
  // regression: local-balancer-upstream-reset-fails-run
  const backend = net.createServer((socket) => socket.resetAndDestroy());
  await new Promise<void>((resolve) =>
    backend.listen(0, '127.0.0.1', () => resolve())
  );
  const address = backend.address();
  if (address === null || typeof address === 'string')
    throw new Error('the test backend did not listen on a TCP port');
  const { port } = address;
  const balancer = startLoadBalancer({
    port: 0,
    backends: [{ id: 'stopping', origin: `http://127.0.0.1:${port}` }],
  });
  try {
    const response = await fetch(`${balancer.origin}/api/mutations`, {
      method: 'POST',
      body: '{}',
    });
    expect(response.status).toBe(502);
    expect(response.headers.get('x-lb-backend')).toBe('stopping');
  } finally {
    await balancer.stop();
    backend.close();
  }
});

function recordedNetwork(ms: number): {
  readonly latency: { readonly ms: number; sleep(ms: number): Promise<void> };
  readonly waits: number[];
} {
  const waits: number[] = [];
  return {
    waits,
    latency: {
      ms,
      sleep: (wait) => {
        waits.push(wait);
        return Promise.resolve();
      },
    },
  };
}

test('an edge latency delays a request and its answer, as a network does', async () => {
  const backend = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: () => new Response('answered'),
  });
  const network = recordedNetwork(60);
  const balancer = startLoadBalancer({
    port: 0,
    backends: [{ id: 'api', origin: backend.url.origin }],
    latency: network.latency,
  });
  try {
    const response = await fetch(`${balancer.origin}/api/health`);
    expect(await response.text()).toBe('answered');
    expect(network.waits).toEqual([60, 60]);
  } finally {
    await balancer.stop();
    await backend.stop(true);
  }
});

test('an edge latency delays every socket frame each way and keeps frames in order', async () => {
  const backend = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(request, server) {
      if (server.upgrade(request)) return;
      return new Response(null, { status: 400 });
    },
    websocket: {
      message(socket, message) {
        socket.send(message);
      },
    },
  });
  const network = recordedNetwork(50);
  const balancer = startLoadBalancer({
    port: 0,
    backends: [{ id: 'room', origin: backend.url.origin }],
    latency: network.latency,
  });
  const socket = new WebSocket(
    `${balancer.origin.replace('http:', 'ws:')}/api/room?topic=space:test`
  );
  try {
    const replies: string[] = [];
    const both = new Promise<void>((resolve, reject) => {
      socket.addEventListener('message', (event) => {
        replies.push(String(event.data));
        if (replies.length === 2) resolve();
      });
      socket.addEventListener('error', () => reject(new Error('socket error')));
    });
    await new Promise<void>((resolve) =>
      socket.addEventListener('open', () => resolve())
    );
    socket.send('first');
    socket.send('second');
    await both;
    expect(replies).toEqual(['first', 'second']);
    expect(network.waits.length).toBeGreaterThanOrEqual(5);
    expect(new Set(network.waits)).toEqual(new Set([50]));
  } finally {
    socket.close();
    await balancer.stop();
    await backend.stop(true);
  }
});

test('every request for the pub/sub hub reaches one instance, as one Durable Object would', async () => {
  const backends = ['a', 'b', 'c'].map((id) =>
    Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: () => new Response(id),
    })
  );
  const balancer = startLoadBalancer({
    port: 0,
    backends: backends.map((backend, index) => ({
      id: String(index),
      origin: backend.url.origin,
    })),
  });
  try {
    const answers = new Set<string>();
    for (const path of [
      '/api/pubsub',
      '/__pubsub-hub/publish',
      '/api/pubsub',
      '/__pubsub-hub/publish',
      '/__pubsub-hub/service',
    ]) {
      answers.add(await (await fetch(`${balancer.origin}${path}`)).text());
    }
    expect(answers.size).toBe(1);
    const spread = new Set<string>();
    for (let i = 0; i < 3; i++) {
      spread.add(await (await fetch(`${balancer.origin}/api/query`)).text());
    }
    expect(spread.size).toBe(3);
  } finally {
    await balancer.stop();
    for (const backend of backends) await backend.stop(true);
  }
});

test('room WebSocket upgrades forward auth headers and close codes', async () => {
  const seenAuth: string[] = [];
  const backend = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(request, server) {
      seenAuth.push(request.headers.get('authorization') ?? '');
      if (server.upgrade(request)) return;
      return new Response(null, { status: 400 });
    },
    websocket: {
      open(socket) {
        socket.close(4001, 'space access ended');
      },
      message() {},
    },
  });
  const balancer = startLoadBalancer({
    port: 0,
    backends: [{ id: 'room', origin: backend.url.origin }],
  });
  try {
    const closed = await new Promise<{ code: number; reason: string }>(
      (resolve, reject) => {
        const ws: unknown = Reflect.construct(WebSocket, [
          `${balancer.origin.replace('http:', 'ws:')}/api/room?topic=space:test`,
          { headers: { Authorization: 'Bearer secret-token' } },
        ]);
        if (!(ws instanceof WebSocket)) {
          reject(new Error('WebSocket failed to construct'));
          return;
        }
        ws.addEventListener('close', (event) =>
          resolve({ code: event.code, reason: event.reason })
        );
        ws.addEventListener('error', () =>
          reject(new Error('unexpected websocket error'))
        );
      }
    );
    expect(seenAuth).toEqual(['Bearer secret-token']);
    expect(closed).toEqual({ code: 4001, reason: 'space access ended' });
  } finally {
    await balancer.stop();
    await backend.stop(true);
  }
});

test('room WebSocket upgrades do not open the client socket when upstream rejects with 403', async () => {
  const backend = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch() {
      return Response.json({ error: 'not in the space' }, { status: 403 });
    },
  });
  const balancer = startLoadBalancer({
    port: 0,
    backends: [{ id: 'room', origin: backend.url.origin }],
  });
  try {
    let openedRejected = false;
    await new Promise<void>((resolve) => {
      const ws = new WebSocket(
        `${balancer.origin.replace('http:', 'ws:')}/api/room?topic=space:test`
      );
      ws.addEventListener('open', () => {
        openedRejected = true;
      });
      ws.addEventListener('close', () => resolve());
      ws.addEventListener('error', () => resolve());
    });
    expect(openedRejected).toBe(false);
  } finally {
    await balancer.stop();
    await backend.stop(true);
  }
});
