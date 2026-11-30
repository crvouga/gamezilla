import { expect, test } from 'bun:test';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import {
  type HubSocket,
  PubSubHub,
} from '@pkgs/pubsub-websocket-server-ts/hub';
import {
  decodeHubGrants,
  encodeHubGrants,
} from '@pkgs/pubsub-websocket-server-ts/hub-http';
import { createMemoryHubStore } from '@pkgs/pubsub-websocket-server-ts/memory-hub-store';
import {
  encodeFrame,
  parseHubFrame,
} from '@pkgs/pubsub-websocket-shared-ts/wire';

function hubWith(connIds: readonly string[]) {
  const sent = new Map<string, string[]>();
  const live = new Map<string, HubSocket>();
  for (const connId of connIds) {
    sent.set(connId, []);
    live.set(connId, {
      send: (raw) => sent.get(connId)?.push(raw),
      close: () => live.delete(connId),
    });
  }
  const hub = new PubSubHub({
    store: createMemoryHubStore(),
    socket: (connId) => live.get(connId) ?? null,
    logger: createNoopLogger(),
  });
  const frames = (connId: string) =>
    (sent.get(connId) ?? []).map((raw) => parseHubFrame(raw));
  return { hub, live, frames };
}

test('a connection hears only topics it was granted and subscribed to', async () => {
  const h = hubWith(['a', 'b']);
  await h.hub.open('a', ['user:a']);
  await h.hub.open('b', ['user:b']);
  await h.hub.message('a', encodeFrame({ op: 'sub', topic: 'user:a' }));
  await h.hub.message('b', encodeFrame({ op: 'sub', topic: 'user:a' }));
  expect(await h.hub.publish('user:a', '{"n":1}')).toBe(1);
  expect(h.frames('a')).toEqual([
    { op: 'grants', topics: ['user:a'] },
    { op: 'suback', topic: 'user:a' },
    { op: 'msg', topic: 'user:a', data: '{"n":1}' },
  ]);
  expect(h.frames('b')).toEqual([
    { op: 'grants', topics: ['user:b'] },
    { op: 'refused', topic: 'user:a' },
  ]);
});

test('a client publish on an ungranted topic reaches nobody', async () => {
  const h = hubWith(['a', 'b']);
  await h.hub.open('a', null);
  await h.hub.open('b', ['user:b']);
  await h.hub.message('a', encodeFrame({ op: 'sub', topic: 'room:x' }));
  await h.hub.message(
    'b',
    encodeFrame({ op: 'pub', topic: 'room:x', data: '"forged"' })
  );
  await h.hub.message(
    'a',
    encodeFrame({ op: 'pub', topic: 'room:x', data: '"real"' })
  );
  expect(h.frames('a').at(-1)).toEqual({
    op: 'msg',
    topic: 'room:x',
    data: '"real"',
  });
  expect(h.frames('a').filter((f) => f?.op === 'msg')).toHaveLength(1);
});

test('unsubscribing, closing and vanishing sockets all stop delivery', async () => {
  const h = hubWith(['a', 'b', 'c']);
  for (const connId of ['a', 'b', 'c']) {
    await h.hub.open(connId, null);
    await h.hub.message(connId, encodeFrame({ op: 'sub', topic: 't' }));
  }
  await h.hub.message('a', encodeFrame({ op: 'unsub', topic: 't' }));
  await h.hub.close('b');
  h.live.delete('c');
  expect(await h.hub.publish('t', '1')).toBe(0);
  // The vanished socket's subscription was forgotten on the way.
  h.live.set('c', { send: () => undefined, close: () => undefined });
  expect(await h.hub.publish('t', '1')).toBe(0);
});

test('a frame from a connection the hub never admitted closes it', async () => {
  const closed: number[] = [];
  const hub = new PubSubHub({
    store: createMemoryHubStore(),
    socket: () => ({
      send: () => undefined,
      close: (code) => closed.push(code),
    }),
    logger: createNoopLogger(),
  });
  await hub.message('stranger', encodeFrame({ op: 'sub', topic: 't' }));
  expect(closed).toEqual([1011]);
});

test('grants survive the header round trip and nothing else passes as grants', () => {
  expect(decodeHubGrants(encodeHubGrants(['user:a', 'space:b']))).toEqual([
    'user:a',
    'space:b',
  ]);
  expect(decodeHubGrants(encodeHubGrants(null))).toBeNull();
  expect(decodeHubGrants(null)).toBeUndefined();
  expect(decodeHubGrants('{"topics":[]}')).toBeUndefined();
  expect(decodeHubGrants('[1]')).toBeUndefined();
});
