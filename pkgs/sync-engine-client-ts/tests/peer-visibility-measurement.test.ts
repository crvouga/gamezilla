import { afterEach, expect, test } from 'bun:test';
import { type Meter, type MeterProvider, metrics } from '@opentelemetry/api';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { installSyncPerformance } from '@pkgs/observability-root-shared-ts/metric-contract';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import {
  commitPendingPushSeqs,
  handlePush,
} from '@pkgs/sync-engine-client-ts/attach-push-handle';
import { createPushSubscriptions } from '@pkgs/sync-engine-client-ts/push-subscriptions';
import type { SubscriptionRuntime } from '@pkgs/sync-engine-client-ts/subscription-runtime';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';

afterEach(() => metrics.disable());

function peerOutcomes(): Record<string, string>[] {
  const outcomes: Record<string, string>[] = [];
  const meter = {
    createCounter: (name: string) => ({
      add: (_: number, attrs: Record<string, string>) => {
        if (
          name === 'sync.work.target' &&
          attrs['app.sync.target']?.startsWith('peer-')
        )
          outcomes.push(attrs);
      },
    }),
    createHistogram: () => ({ record: () => {} }),
  } as unknown as Meter;
  metrics.setGlobalMeterProvider({ getMeter: () => meter } as MeterProvider);
  return outcomes;
}

const pubsub: PubSub = {
  publish: async () => undefined,
  subscribe: () => () => undefined,
  status: () => 'connected',
  onStatus: () => () => undefined,
  close: () => undefined,
};

function hearingDevice() {
  const { clock, timers } = createHarnessClock({ startMs: 0 });
  const stop = installSyncPerformance(clock.now, {
    timers,
    cohort: () => 'foreground',
  });
  const db = {
    query: async () => [],
    run: async () => ({ changes: 1 }),
  } as unknown as SqlClient;
  const bag = createPushSubscriptions({
    pubsub,
    runtime: {
      listActive: () => [],
      wakeScope: () => undefined,
      wakeScopes: () => undefined,
    } as unknown as SubscriptionRuntime,
    queryRegistry: {} as QueryRegistry,
    getChannelsCtx: () => ({ actorId: 'reader' }),
    remakePubSub: () => pubsub,
    db,
    timers,
    now: clock.now,
  });
  bag.topicToScopes.set('room:space', new Set(['scope:moves']));
  return { clock, bag, stop };
}

// regression: peer-changes-never-measured
test("another person's change shown soon after reaching the device counts as good", async () => {
  const outcomes = peerOutcomes();
  const { clock, bag, stop } = hearingDevice();
  try {
    await handlePush(bag, 'room:space', { pushSeq: '1' });
    clock.advance(150);
    await commitPendingPushSeqs(bag, ['scope:moves']);
    expect(
      outcomes.map((o) => [o['app.sync.target'], o['app.outcome']])
    ).toEqual([
      ['peer-fast', 'good'],
      ['peer-tail', 'good'],
    ]);
    expect(outcomes.every((o) => o['app.sync.cohort'] === 'foreground')).toBe(
      true
    );
  } finally {
    stop();
  }
});

// regression: peer-changes-never-measured
test("another person's change shown late counts against only the target it missed", async () => {
  const outcomes = peerOutcomes();
  const { clock, bag, stop } = hearingDevice();
  try {
    await handlePush(bag, 'room:space', { pushSeq: '1' });
    clock.advance(500);
    await commitPendingPushSeqs(bag, ['scope:moves']);
    expect(
      outcomes.map((o) => [o['app.sync.target'], o['app.outcome']])
    ).toEqual([
      ['peer-fast', 'bad'],
      ['peer-tail', 'good'],
    ]);
  } finally {
    stop();
  }
});

// regression: peer-changes-never-measured
test("another person's change never shown is bad at the deadline", async () => {
  const outcomes = peerOutcomes();
  const { clock, bag, stop } = hearingDevice();
  try {
    await handlePush(bag, 'room:space', { pushSeq: '1' });
    clock.advance(1_000);
    expect(
      outcomes.map((o) => [o['app.sync.target'], o['app.outcome']])
    ).toEqual([
      ['peer-fast', 'bad'],
      ['peer-tail', 'bad'],
    ]);
  } finally {
    stop();
  }
});
