import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { attachPush } from '@pkgs/sync-engine-client-ts/attach-push';
import { ensureFrameworkSchema } from '@pkgs/sync-engine-client-ts/local-schema';
import type { MergeApplierDeps } from '@pkgs/sync-engine-client-ts/merge';
import { SubscriptionRuntime } from '@pkgs/sync-engine-client-ts/subscription-runtime';
import { createTableChangeBus } from '@pkgs/sync-engine-client-ts/table-change-bus';
import type {
  QueryDef,
  QueryRegistry,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import type { TopicMap } from '@pkgs/sync-engine-shared-ts/topic-map';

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

async function createIncrementalTopicFixture() {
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
  const batches: string[][] = [];
  const runtime = new SubscriptionRuntime({
    actorId: () => 'actor',
    db,
    postQueries: async (batch) => {
      batches.push(batch.map((q) => q.name));
      return batch.map(() => ({ status: 'not_modified' as const }));
    },
    getMergeDeps: () => mergeDeps,
    onError: () => undefined,
    onSynced: () => undefined,
    timers,
    coalesceMs: 0,
    reconcileIntervalMs: 0,
  });
  const pubsub: PubSub = {
    publish: async () => undefined,
    subscribe: () => () => undefined,
    status: () => 'connected',
    onStatus: () => () => undefined,
    close: () => undefined,
  };
  const makeQuery = (name: string, topic: string): QueryDef<unknown> => ({
    storage: 'entities',
    authority: 'server',
    name,
    run: async () => ({}),
    hydrates: [],
    entryChannel: () => [topic],
  });
  const queryRegistry: QueryRegistry = {
    existing: makeQuery('existing', 'user:actor'),
    extra: makeQuery('extra', 'room:extra'),
  };
  return { timers, db, batches, runtime, pubsub, queryRegistry };
}

test('incremental push topic changes wake only scopes on newly added topics and skip unrelated scopes', async () => {
  const { timers, db, batches, runtime, pubsub, queryRegistry } =
    await createIncrementalTopicFixture();
  runtime.start();
  const existingSub = runtime.subscribe({ name: 'existing', params: {} });
  await existingSub.waitForFirstSync();
  const detach = attachPush({
    pubsub,
    runtime,
    queryRegistry,
    getChannelsCtx: () => ({ actorId: 'actor' }),
    remakePubSub: () => pubsub,
    db,
    timers,
    now: () => 0,
  });
  try {
    for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
    batches.length = 0;

    const extraSub = runtime.subscribe({ name: 'extra', params: {} });
    await extraSub.waitForFirstSync();
    for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
    expect(batches.flat()).not.toContain('existing');
    expect(batches.flat()).toContain('extra');

    batches.length = 0;
    extraSub.unsubscribe();
    for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
    expect(batches).toEqual([]);
  } finally {
    detach();
    existingSub.unsubscribe();
    await runtime.stopAndDrain();
    await db.disconnect();
  }
});

function grantFixture() {
  const membership: QueryDef<unknown> = {
    storage: 'entities',
    authority: 'server',
    name: 'membership',
    run: async () => ({}),
    hydrates: ['memberships'],
    entryChannel: () => ['user:actor'],
  };
  const visible: QueryDef<unknown> = {
    storage: 'entities',
    authority: 'server',
    name: 'visible',
    run: async () => ({}),
    hydrates: ['places'],
    entryChannel: () => ['user:actor'],
  };
  const topicMap: TopicMap = {
    memberships: {
      topics: () => [],
      subscribeTopics: (row) => [`room:${String(row['place_id'])}`],
    },
  };
  return { queryRegistry: { membership, visible }, topicMap };
}

// regression: held-row-grant-skips-other-queries
test('a held row granting a new topic to a live subscription fetches every subscription again', async () => {
  const { timers, db, batches, runtime, pubsub } =
    await createIncrementalTopicFixture();
  await db.run(sql`
    CREATE TABLE memberships (id TEXT PRIMARY KEY, place_id TEXT, deleted_at TEXT)
  `);
  const { queryRegistry, topicMap } = grantFixture();
  runtime.start();
  const membershipSub = runtime.subscribe({ name: 'membership', params: {} });
  const visibleSub = runtime.subscribe({ name: 'visible', params: {} });
  await membershipSub.waitForFirstSync();
  await visibleSub.waitForFirstSync();
  let refreshTopics = (): void => undefined;
  const detach = attachPush({
    pubsub,
    runtime,
    queryRegistry,
    topicMap,
    getChannelsCtx: () => ({ actorId: 'actor' }),
    remakePubSub: () => pubsub,
    onBindTopicRefresh: (refresh) => {
      refreshTopics = refresh;
    },
    db,
    timers,
    now: () => 0,
  });
  try {
    for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
    batches.length = 0;

    await db.run(sql`
      INSERT INTO memberships (id, place_id, deleted_at)
      VALUES ('m1', 'granted', NULL)
    `);
    refreshTopics();
    for (let turn = 0; turn < 200; turn += 1) await Promise.resolve();
    expect(batches.flat()).toContain('visible');
  } finally {
    detach();
    membershipSub.unsubscribe();
    visibleSub.unsubscribe();
    await runtime.stopAndDrain();
    await db.disconnect();
  }
});
