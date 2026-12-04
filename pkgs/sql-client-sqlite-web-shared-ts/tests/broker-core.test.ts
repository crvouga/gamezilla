import { expect, test } from 'bun:test';
import type { BrokerPort } from '@pkgs/sql-client-sqlite-web-shared-ts/broker-core';
import { createBrokerCore } from '@pkgs/sql-client-sqlite-web-shared-ts/broker-core';
import type {
  BrokerToTabMessage,
  RpcRequest,
  RpcResponse,
} from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';

function mockTimers() {
  let now = 0;
  const timeouts = new Map<number, { fn: () => void; due: number }>();
  let nextId = 1;
  return {
    now: () => now,
    setTimeout: (fn: () => void, ms: number) => {
      const id = nextId++;
      timeouts.set(id, { fn, due: now + ms });
      return id;
    },
    clearTimeout: (id: unknown) => {
      if (typeof id === 'number') timeouts.delete(id);
    },
    advance: (ms: number) => {
      now += ms;
      for (const [id, entry] of [...timeouts]) {
        if (entry.due <= now) {
          timeouts.delete(id);
          entry.fn();
        }
      }
    },
  };
}

function mockPort(id: string, inbox: BrokerToTabMessage[]): BrokerPort {
  return {
    id,
    postMessage: (message) => {
      inbox.push(message);
    },
  };
}

function responseTo(
  inbox: readonly BrokerToTabMessage[],
  id: string
): RpcResponse {
  for (const message of inbox) {
    if ('ok' in message && message.id === id) return message;
  }
  throw new Error(`no response with id ${id} in inbox`);
}

function requestTo(
  inbox: readonly BrokerToTabMessage[],
  op: string
): RpcRequest {
  for (const message of inbox) {
    if ('op' in message && message.op === op) return message;
  }
  throw new Error(`no ${op} request in inbox`);
}

test('broker-core: concurrent connect dedupes to one owner', async () => {
  const timers = mockTimers();
  const broker = createBrokerCore(timers);
  const aInbox: BrokerToTabMessage[] = [];
  const bInbox: BrokerToTabMessage[] = [];
  broker.attachPort(mockPort('a', aInbox));
  broker.attachPort(mockPort('b', bInbox));

  broker.handleMessage('a', {
    id: 'c1',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  broker.handleMessage('b', {
    id: 'c2',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });

  await Promise.resolve();
  await Promise.resolve();

  expect(responseTo(aInbox, 'c1')).toMatchObject({
    ok: true,
    result: { role: 'owner' },
  });
  expect(responseTo(bInbox, 'c2')).toMatchObject({
    ok: true,
    result: { role: 'proxy' },
  });
  expect(broker.getSlot('db1')?.refCount).toBe(2);
  expect(broker.getSlot('db1')?.ownerPortId).toBe('a');
});

test('broker-core: refcount disconnect schedules close after grace', async () => {
  const timers = mockTimers();
  const broker = createBrokerCore(timers);
  const inbox: BrokerToTabMessage[] = [];
  broker.attachPort(mockPort('a', inbox));
  broker.handleMessage('a', {
    id: 'c1',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  await Promise.resolve();
  broker.handleMessage('a', {
    id: 'd1',
    dbName: 'db1',
    op: 'disconnect',
    payload: {},
  });
  expect(broker.getSlot('db1')?.refCount).toBe(0);
  timers.advance(4_999);
  expect(broker.getSlot('db1')).toBeDefined();
  timers.advance(2);
  expect(broker.getSlot('db1')).toBeUndefined();
});

test('broker-core: routes proxy RPC to owner and returns response', async () => {
  const timers = mockTimers();
  const broker = createBrokerCore(timers);
  const ownerInbox: BrokerToTabMessage[] = [];
  const proxyInbox: BrokerToTabMessage[] = [];
  broker.attachPort(mockPort('owner', ownerInbox));
  broker.attachPort(mockPort('proxy', proxyInbox));
  broker.handleMessage('owner', {
    id: 'c1',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  broker.handleMessage('proxy', {
    id: 'c2',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  await Promise.resolve();
  await Promise.resolve();
  ownerInbox.length = 0;
  proxyInbox.length = 0;

  broker.handleMessage('proxy', {
    id: 'q1',
    dbName: 'db1',
    op: 'query',
    payload: { sql: 'SELECT 1', values: [] },
  });
  const forwarded = requestTo(ownerInbox, 'query');
  expect(forwarded.from).toBe('proxy');

  broker.handleMessage('owner', {
    id: forwarded.id,
    ok: true,
    result: [{ n: 1 }],
  });
  expect(responseTo(proxyInbox, 'q1')).toMatchObject({
    ok: true,
    result: [{ n: 1 }],
  });
});

test('broker-core: heartbeat reaper detaches silent ports and promotes owner', async () => {
  const timers = mockTimers();
  const broker = createBrokerCore(timers);
  const aInbox: BrokerToTabMessage[] = [];
  const bInbox: BrokerToTabMessage[] = [];
  broker.attachPort(mockPort('a', aInbox));
  broker.attachPort(mockPort('b', bInbox));
  broker.handleMessage('a', {
    id: 'c1',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  broker.handleMessage('b', {
    id: 'c2',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  await Promise.resolve();
  await Promise.resolve();

  timers.advance(16_000);
  broker.handleMessage('b', {
    id: 'h1',
    dbName: 'db1',
    op: 'heartbeat',
    payload: {},
  });
  broker.tickHeartbeatReaper();

  expect(broker.getSlot('db1')?.ownerPortId).toBe('b');
  const become = bInbox.find((m) => 'op' in m && m.op === 'becomeOwner');
  expect(become).toBeDefined();
});

test('broker-core: a silent page that still holds its liveness lock keeps the database', async () => {
  const timers = mockTimers();
  const gone = new Map<string, () => void>();
  const broker = createBrokerCore(timers, (lock, onGone) => {
    gone.set(lock, onGone);
    return true;
  });
  const backgroundInbox: BrokerToTabMessage[] = [];
  const foregroundInbox: BrokerToTabMessage[] = [];
  broker.attachPort(mockPort('background', backgroundInbox));
  broker.attachPort(mockPort('foreground', foregroundInbox));
  broker.handleMessage('background', {
    id: 'c1',
    dbName: 'db1',
    op: 'connect',
    payload: { liveness: 'page:1' },
  });
  broker.handleMessage('foreground', {
    id: 'c2',
    dbName: 'db1',
    op: 'connect',
    payload: { liveness: 'page:2' },
  });
  await Promise.resolve();
  await Promise.resolve();

  timers.advance(60_000);
  broker.tickHeartbeatReaper();

  expect(broker.getSlot('db1')?.ownerPortId).toBe('background');
  expect(foregroundInbox.some((m) => 'op' in m && m.op === 'becomeOwner')).toBe(
    false
  );

  gone.get('page:1')?.();

  expect(broker.getSlot('db1')?.ownerPortId).toBe('foreground');
  expect(foregroundInbox.some((m) => 'op' in m && m.op === 'becomeOwner')).toBe(
    true
  );
});

test('broker-core: force-release-all waits for owner releaseOwner ack before clearing', async () => {
  const timers = mockTimers();
  const broker = createBrokerCore(timers);
  const ownerInbox: BrokerToTabMessage[] = [];
  const resetInbox: BrokerToTabMessage[] = [];
  broker.attachPort(mockPort('owner', ownerInbox));
  broker.attachPort(mockPort('reset', resetInbox));
  broker.handleMessage('owner', {
    id: 'c1',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  await Promise.resolve();
  ownerInbox.length = 0;

  broker.handleMessage('reset', {
    id: 'force-release-all',
    type: 'force-release-all',
  });
  const release = requestTo(ownerInbox, 'releaseOwner');
  expect(release).toBeDefined();
  expect(broker.getSlot('db1')).toBeDefined();
  expect(
    resetInbox.find((m) => 'ok' in m && m.id === 'force-release-all')
  ).toBeUndefined();

  broker.handleMessage('owner', {
    id: release.id,
    ok: true,
    result: null,
  });
  expect(broker.getSlot('db1')).toBeUndefined();
  expect(responseTo(resetInbox, 'force-release-all')).toMatchObject({
    ok: true,
  });
});

test('broker-core: force-release-all clears slots on owner-ack timeout', async () => {
  const timers = mockTimers();
  const broker = createBrokerCore(timers);
  const ownerInbox: BrokerToTabMessage[] = [];
  const resetInbox: BrokerToTabMessage[] = [];
  broker.attachPort(mockPort('owner', ownerInbox));
  broker.attachPort(mockPort('reset', resetInbox));
  broker.handleMessage('owner', {
    id: 'c1',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  await Promise.resolve();

  broker.handleMessage('reset', {
    id: 'force-release-all',
    type: 'force-release-all',
  });
  expect(broker.getSlot('db1')).toBeDefined();
  timers.advance(4_000);
  expect(broker.getSlot('db1')).toBeUndefined();
  expect(responseTo(resetInbox, 'force-release-all')).toMatchObject({
    ok: true,
  });
});

test('broker-core: fans out db-changed to peer ports only', async () => {
  const timers = mockTimers();
  const broker = createBrokerCore(timers);
  const aInbox: BrokerToTabMessage[] = [];
  const bInbox: BrokerToTabMessage[] = [];
  broker.attachPort(mockPort('a', aInbox));
  broker.attachPort(mockPort('b', bInbox));
  broker.handleMessage('a', {
    id: 'c1',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  broker.handleMessage('b', {
    id: 'c2',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  await Promise.resolve();
  await Promise.resolve();
  aInbox.length = 0;
  bInbox.length = 0;

  broker.handleMessage('a', {
    type: 'db-changed',
    dbName: 'db1',
  });
  expect(aInbox).toHaveLength(0);
  expect(bInbox).toEqual([{ type: 'db-changed', dbName: 'db1' }]);
});

test('broker-core: proxy RPC with no owner returns E_LEADER_LOST', () => {
  const timers = mockTimers();
  const broker = createBrokerCore(timers);
  const inbox: BrokerToTabMessage[] = [];
  broker.attachPort(mockPort('proxy', inbox));
  broker.handleMessage('proxy', {
    id: 'q1',
    dbName: 'missing',
    op: 'query',
    payload: { sql: 'SELECT 1', values: [] },
  });
  expect(responseTo(inbox, 'q1')).toMatchObject({
    ok: false,
    error: { code: 'E_LEADER_LOST' },
  });
});

test('broker-core: detach owner mid-proxy RPC returns E_LEADER_LOST immediately', async () => {
  const timers = mockTimers();
  const broker = createBrokerCore(timers);
  const ownerInbox: BrokerToTabMessage[] = [];
  const proxyInbox: BrokerToTabMessage[] = [];
  broker.attachPort(mockPort('owner', ownerInbox));
  broker.attachPort(mockPort('proxy', proxyInbox));
  broker.handleMessage('owner', {
    id: 'c1',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  broker.handleMessage('proxy', {
    id: 'c2',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  await Promise.resolve();
  await Promise.resolve();
  proxyInbox.length = 0;

  broker.handleMessage('proxy', {
    id: 'q1',
    dbName: 'db1',
    op: 'query',
    payload: { sql: 'SELECT 1', values: [] },
  });
  broker.detachPort('owner');

  expect(responseTo(proxyInbox, 'q1')).toMatchObject({
    ok: false,
    error: { code: 'E_LEADER_LOST' },
  });
});

test('broker-core: force-release-all rejects in-flight proxy RPCs', async () => {
  const timers = mockTimers();
  const broker = createBrokerCore(timers);
  const ownerInbox: BrokerToTabMessage[] = [];
  const proxyInbox: BrokerToTabMessage[] = [];
  broker.attachPort(mockPort('owner', ownerInbox));
  broker.attachPort(mockPort('proxy', proxyInbox));
  broker.handleMessage('owner', {
    id: 'c1',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  broker.handleMessage('proxy', {
    id: 'c2',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  await Promise.resolve();
  await Promise.resolve();
  proxyInbox.length = 0;

  broker.handleMessage('proxy', {
    id: 'q1',
    dbName: 'db1',
    op: 'query',
    payload: { sql: 'SELECT 1', values: [] },
  });
  broker.forceReleaseAll();
  expect(responseTo(proxyInbox, 'q1')).toMatchObject({
    ok: false,
    error: { code: 'E_LEADER_LOST' },
  });
  timers.advance(4_000);
  expect(broker.getSlot('db1')).toBeUndefined();
});

test('broker-core: reconnect during close grace cancels releaseOwner', async () => {
  const timers = mockTimers();
  const broker = createBrokerCore(timers);
  const inbox: BrokerToTabMessage[] = [];
  broker.attachPort(mockPort('a', inbox));
  broker.handleMessage('a', {
    id: 'c1',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  await Promise.resolve();
  broker.handleMessage('a', {
    id: 'd1',
    dbName: 'db1',
    op: 'disconnect',
    payload: {},
  });
  inbox.length = 0;
  broker.handleMessage('a', {
    id: 'c2',
    dbName: 'db1',
    op: 'connect',
    payload: {},
  });
  await Promise.resolve();
  timers.advance(10_000);
  expect(broker.getSlot('db1')?.refCount).toBe(1);
  expect(inbox.some((m) => 'op' in m && m.op === 'releaseOwner')).toBe(false);
});
