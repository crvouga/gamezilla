import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import { attachPush } from '@pkgs/sync-engine-client-ts/attach-push';
import { SubscriptionRuntime } from '@pkgs/sync-engine-client-ts/subscription-runtime';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
import { fakeMergeDeps } from './fake-merge-deps';
import { fakeSqlClient } from './fake-sql-client';

// regression: push-subscribes-to-other-peoples-user-topics
test('push subscribes only to the topics the person can be granted', async () => {
  const { timers } = createHarnessClock();
  const db = fakeSqlClient();
  const mergeDeps = fakeMergeDeps();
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
  const queryRegistry: QueryRegistry = {
    rows: {
      storage: 'entities',
      authority: 'server',
      name: 'rows',
      hydrates: [],
      run: async () => ({}),
      entryChannel: () => ['user:reader', 'user:host', 'room:space'],
    },
  };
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
  }
});
