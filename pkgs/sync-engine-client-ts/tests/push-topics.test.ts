import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import { attachPush } from '@pkgs/sync-engine-client-ts/attach-push';
import { ensureFrameworkSchema } from '@pkgs/sync-engine-client-ts/local-schema';
import type { MergeApplierDeps } from '@pkgs/sync-engine-client-ts/merge';
import { SubscriptionRuntime } from '@pkgs/sync-engine-client-ts/subscription-runtime';
import { createTableChangeBus } from '@pkgs/sync-engine-client-ts/table-change-bus';
import type {
  QueryDef,
  QueryRegistry,
} from '@pkgs/sync-engine-shared-ts/queries-types';

function pushFixture(subscribed: string[]) {
  const pubsub: PubSub = {
    publish: async () => undefined,
    subscribe: (topic) => {
      subscribed.push(topic);
      return () => undefined;
    },
    status: () => 'connected',
    onStatus: () => () => undefined,
    close: () => undefined,
  };
  const rows: QueryDef<unknown> = {
    storage: 'entities',
    authority: 'server',
    name: 'rows',
    run: async () => ({}),
    hydrates: [],
    entryChannel: () => ['user:reader', 'user:host', 'room:space'],
  };
  const queryRegistry: QueryRegistry = { rows };
  return { pubsub, queryRegistry };
}

// regression: push-subscribes-to-other-peoples-user-topics
test('push subscribes only to the topics the person can be granted', async () => {
  const { timers } = createHarnessClock();
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await ensureFrameworkSchema(db);
  const mergeDeps: MergeApplierDeps = {
    db,
    registry: {},
    bus: createTableChangeBus(),
    clientId: 'device',
    env: {
      actorId: 'actor',
      deviceId: 'device',
      accountId: null,
      isAnon: true,
      now: () => new Date(0),
      createId: () => 'fixture-id',
    },
  };
  const runtime = new SubscriptionRuntime({
    actorId: () => 'actor',
    db,
    postQueries: async (batch) =>
      batch.map(() => ({ status: 'not_modified' as const })),
    getMergeDeps: () => mergeDeps,
    onError: () => undefined,
    onSynced: () => undefined,
    timers,
    coalesceMs: 0,
    reconcileIntervalMs: 0,
  });
  const subscribed: string[] = [];
  const { pubsub, queryRegistry } = pushFixture(subscribed);
  runtime.start();
  await runtime.subscribe({ name: 'rows', params: {} }).waitForFirstSync();
  const detach = attachPush({
    pubsub,
    runtime,
    queryRegistry,
    getChannelsCtx: () => ({ actorId: 'reader' }),
    remakePubSub: () => pubsub,
    canSubscribe: (topic) =>
      !topic.startsWith('user:') || topic === 'user:reader',
    db,
    timers,
    now: () => 0,
  });
  try {
    for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
    expect([...subscribed].sort()).toEqual(['room:space', 'user:reader']);
  } finally {
    detach();
    await runtime.stopAndDrain();
    await db.disconnect();
  }
});

function entityQueryFor(name: string, topic: string): QueryDef<unknown> {
  return {
    storage: 'entities',
    authority: 'server',
    name,
    run: async () => ({}),
    hydrates: [],
    entryChannel: () => [topic],
  };
}

function connectedPubSub(): PubSub {
  return {
    publish: async () => undefined,
    subscribe: () => () => undefined,
    status: () => 'connected',
    onStatus: () => () => undefined,
    close: () => undefined,
  };
}

async function openTopicWakeFixture() {
  const { timers } = createHarnessClock();
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await ensureFrameworkSchema(db);
  const mergeDeps: MergeApplierDeps = {
    db,
    registry: {},
    bus: createTableChangeBus(),
    clientId: 'device',
    env: {
      actorId: 'actor',
      deviceId: 'device',
      accountId: null,
      isAnon: true,
      now: () => new Date(0),
      createId: () => 'fixture-id',
    },
  };
  const postedBatches: string[][] = [];
  const runtime = new SubscriptionRuntime({
    actorId: () => 'actor',
    db,
    postQueries: async (batch) => {
      postedBatches.push(batch.map((item) => item.name));
      return batch.map(() => ({ status: 'not_modified' as const }));
    },
    getMergeDeps: () => mergeDeps,
    onError: () => undefined,
    onSynced: () => undefined,
    timers,
    coalesceMs: 0,
    reconcileIntervalMs: 0,
  });
  const pubsub = connectedPubSub();
  runtime.start();
  await runtime.subscribe({ name: 'base', params: {} }).waitForFirstSync();
  const detach = attachPush({
    pubsub,
    runtime,
    queryRegistry: {
      base: entityQueryFor('base', 'user:reader'),
      extra: entityQueryFor('extra', 'room:extra'),
    },
    getChannelsCtx: () => ({ actorId: 'reader' }),
    remakePubSub: () => pubsub,
    db,
    timers,
    now: () => 0,
  });
  return { db, runtime, detach, postedBatches };
}

test('topic additions wake only newly subscribed scopes and topic removals trigger no sweep', async () => {
  const { db, runtime, detach, postedBatches } = await openTopicWakeFixture();
  try {
    for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
    postedBatches.length = 0;

    const extraSub = runtime.subscribe({ name: 'extra', params: {} });
    await extraSub.waitForFirstSync();
    for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
    expect(postedBatches.length).toBeGreaterThanOrEqual(1);
    expect(postedBatches.flat()).not.toContain('base');
    expect(new Set(postedBatches.flat())).toEqual(new Set(['extra']));

    postedBatches.length = 0;
    extraSub.unsubscribe();
    for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
    expect(postedBatches).toEqual([]);
  } finally {
    detach();
    await runtime.stopAndDrain();
    await db.disconnect();
  }
});
