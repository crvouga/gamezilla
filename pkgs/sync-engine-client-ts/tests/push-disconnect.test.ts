import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type {
  PubSub,
  PubSubStatus,
} from '@pkgs/pubsub-root-shared-ts/interface';
import { attachPush } from '@pkgs/sync-engine-client-ts/attach-push';
import { SubscriptionRuntime } from '@pkgs/sync-engine-client-ts/subscription-runtime';
import { emptySql, mergeDepsDouble } from './engine-doubles';

function statusPubSub(): {
  readonly pubsub: PubSub;
  readonly notify: (status: PubSubStatus) => void;
} {
  let listener: (status: PubSubStatus) => void = () => undefined;
  const pubsub: PubSub = {
    publish: async () => undefined,
    subscribe: () => () => undefined,
    status: () => 'connected',
    onStatus: (next) => {
      listener = next;
      return () => {
        listener = () => undefined;
      };
    },
    close: () => undefined,
  };
  return { pubsub, notify: (status) => listener(status) };
}

async function settle(): Promise<void> {
  for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
}

// regression: sync-push-loss-hides-outage
test('push loss checks the server once, even when no mutation is pending', async () => {
  const { timers } = createHarnessClock();
  const db = emptySql();
  const mergeDeps = mergeDepsDouble(db);
  let requests = 0;
  let reachable = true;
  const errors: unknown[] = [];
  const unavailable = new TypeError('server unreachable');
  const runtime = new SubscriptionRuntime({
    actorId: () => 'actor',
    db,
    postQueries: async (batch) => {
      requests += 1;
      if (!reachable) throw unavailable;
      return batch.map(() => ({ status: 'not_modified' as const }));
    },
    getMergeDeps: () => mergeDeps,
    onError: (error) => errors.push(error),
    onSynced: () => undefined,
    timers,
    coalesceMs: 0,
    reconcileIntervalMs: 0,
  });
  const { pubsub, notify } = statusPubSub();
  runtime.start();
  await runtime.subscribe({ name: 'rows', params: {} }).waitForFirstSync();
  const detach = attachPush({
    pubsub,
    runtime,
    queryRegistry: {},
    getChannelsCtx: () => ({ actorId: 'reader' }),
    remakePubSub: () => pubsub,
    db,
    timers,
    now: () => 0,
  });
  try {
    reachable = false;
    notify('down');
    await settle();
    notify('down');
    await settle();
    expect(requests).toBe(2);
    expect(errors).toEqual([unavailable]);
    reachable = true;
    notify('connected');
    await settle();
    expect(requests).toBe(3);
  } finally {
    detach();
    await runtime.stopAndDrain();
  }
});
