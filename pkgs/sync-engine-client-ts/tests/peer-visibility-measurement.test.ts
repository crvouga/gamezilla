import { afterEach, expect, test } from 'bun:test';
import {
  type Attributes,
  type Meter,
  type MeterProvider,
  metrics,
} from '@opentelemetry/api';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { installSyncPerformance } from '@pkgs/observability-root-shared-ts/metric-contract';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import {
  commitPendingPushSeqs,
  handlePush,
} from '@pkgs/sync-engine-client-ts/attach-push-handle';
import { createPushSubscriptions } from '@pkgs/sync-engine-client-ts/push-subscriptions';
import { SubscriptionRuntime } from '@pkgs/sync-engine-client-ts/subscription-runtime';
import { emptySql, unexpectedCall } from './engine-doubles';

afterEach(() => metrics.disable());

function stringAttributes(
  attrs: Attributes | undefined
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (typeof value === 'string') out[key] = value;
  }
  return out;
}

function peerOutcomes(): Record<string, string>[] {
  const outcomes: Record<string, string>[] = [];
  const meter: Meter = {
    createCounter: (name: string) => ({
      add: (_value: number, attrs?: Attributes) => {
        const target = attrs?.['app.sync.target'];
        if (
          name === 'sync.work.target' &&
          typeof target === 'string' &&
          target.startsWith('peer-')
        )
          outcomes.push(stringAttributes(attrs));
      },
    }),
    createHistogram: () => ({ record: () => {} }),
    createGauge: unexpectedCall,
    createUpDownCounter: unexpectedCall,
    createObservableGauge: unexpectedCall,
    createObservableCounter: unexpectedCall,
    createObservableUpDownCounter: unexpectedCall,
    addBatchObservableCallback: unexpectedCall,
    removeBatchObservableCallback: unexpectedCall,
  };
  const provider: MeterProvider = { getMeter: () => meter };
  metrics.setGlobalMeterProvider(provider);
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
  const db = emptySql();
  // An unstarted runtime lists no subscriptions and ignores wakes, which is the
  // behaviour this measurement needs from its runtime.
  const runtime = new SubscriptionRuntime({
    actorId: () => 'actor',
    db,
    postQueries: unexpectedCall,
    getMergeDeps: unexpectedCall,
    onError: unexpectedCall,
    onSynced: unexpectedCall,
    timers,
    coalesceMs: 0,
    reconcileIntervalMs: 0,
  });
  const bag = createPushSubscriptions({
    pubsub,
    runtime,
    queryRegistry: {},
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
