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
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import { unsafe } from '@pkgs/sql-root-shared-ts/sql';
import {
  commitPendingPushSeqs,
  handlePush,
} from '@pkgs/sync-engine-client-ts/attach-push-handle';
import { ensureFrameworkSchema } from '@pkgs/sync-engine-client-ts/local-schema';
import type { MergeApplierDeps } from '@pkgs/sync-engine-client-ts/merge';
import { createPushSubscriptions } from '@pkgs/sync-engine-client-ts/push-subscriptions';
import { SubscriptionRuntime } from '@pkgs/sync-engine-client-ts/subscription-runtime';
import { createTableChangeBus } from '@pkgs/sync-engine-client-ts/table-change-bus';
import type { QueryDef } from '@pkgs/sync-engine-shared-ts/queries-types';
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
    clock.advance(300);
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

async function openMovesDb() {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await ensureFrameworkSchema(db);
  await db.run(
    unsafe(`
      CREATE TABLE moves (
        id TEXT PRIMARY KEY,
        fen TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      )
    `)
  );
  return db;
}

const MOVES_QUERY: QueryDef<unknown> = {
  storage: 'entities',
  authority: 'server',
  name: 'moves',
  run: async () => ({}),
  hydrates: ['moves'],
};

function createMovesMergeDeps(
  db: Awaited<ReturnType<typeof openMovesDb>>,
  now: () => number
): MergeApplierDeps {
  return {
    db,
    registry: {},
    bus: createTableChangeBus(),
    clientId: 'dev-1',
    env: {
      actorId: 'reader',
      deviceId: 'dev-1',
      accountId: 'reader',
      isAnon: false,
      now: () => new Date(now()),
      createId: () => 'id-1',
    },
  };
}

async function fanoutHearingDevice() {
  const { clock, timers } = createHarnessClock({ startMs: 0 });
  const stop = installSyncPerformance(clock.now, {
    timers,
    cohort: () => 'foreground',
  });
  const db = await openMovesDb();
  const mergeDeps = createMovesMergeDeps(db, clock.now);
  let refetches = 0;
  const runtime = new SubscriptionRuntime({
    actorId: () => 'reader',
    db,
    postQueries: async (batch) => {
      refetches += 1;
      return batch.map(() => ({ status: 'not_modified' as const }));
    },
    getMergeDeps: () => mergeDeps,
    queryRegistry: { moves: MOVES_QUERY },
    onError: unexpectedCall,
    onSynced: () => undefined,
    timers,
    coalesceMs: 0,
    reconcileIntervalMs: 0,
  });
  runtime.start();
  await runtime.subscribe({ name: 'moves', params: {} }).waitForFirstSync();
  refetches = 0;
  const scope = runtime.listActive()[0]?.scope ?? '';
  const bag = createPushSubscriptions({
    pubsub,
    runtime,
    queryRegistry: { moves: MOVES_QUERY },
    getChannelsCtx: () => ({ actorId: 'reader' }),
    remakePubSub: () => pubsub,
    db,
    timers,
    now: clock.now,
    rowImageFanout: true,
    getMergeDeps: () => mergeDeps,
  });
  bag.topicToScopes.set('user:reader', new Set([scope]));
  return {
    bag,
    refetches: () => refetches,
    close: async () => {
      stop();
      await runtime.stopAndDrain();
      await db.disconnect();
    },
  };
}

test('a contiguous push for an unwatched table keeps the next row-image push on the fast path', async () => {
  const outcomes = peerOutcomes();
  const device = await fanoutHearingDevice();
  try {
    const iso = '2026-12-08T00:00:00.000Z';
    await handlePush(device.bag, 'user:reader', {
      pushSeq: '1',
      tables: ['moves'],
      rows: {
        moves: [
          {
            id: 'm1',
            fen: 'e4',
            created_at: iso,
            updated_at: iso,
            deleted_at: null,
          },
        ],
      },
      checkpoint: '10',
    });
    await handlePush(device.bag, 'user:reader', {
      pushSeq: '2',
      tables: ['unrelated_notices'],
      checkpoint: '20',
    });
    await handlePush(device.bag, 'user:reader', {
      pushSeq: '3',
      tables: ['moves'],
      rows: {
        moves: [
          {
            id: 'm1',
            fen: 'e4 e5',
            created_at: iso,
            updated_at: iso,
            deleted_at: null,
          },
        ],
      },
      checkpoint: '30',
    });
    expect(device.refetches()).toBe(0);
    expect(
      outcomes.map((o) => [o['app.sync.target'], o['app.outcome']])
    ).toEqual([
      ['peer-fast', 'good'],
      ['peer-tail', 'good'],
      ['peer-fast', 'good'],
      ['peer-tail', 'good'],
    ]);
  } finally {
    await device.close();
  }
});

test('a gapped push for an unwatched table does not mask a missed sequence before the next push', async () => {
  const device = await fanoutHearingDevice();
  try {
    const iso = '2026-12-08T00:00:00.000Z';
    await handlePush(device.bag, 'user:reader', {
      pushSeq: '1',
      tables: ['moves'],
      rows: {
        moves: [
          {
            id: 'm1',
            fen: 'e4',
            created_at: iso,
            updated_at: iso,
            deleted_at: null,
          },
        ],
      },
      checkpoint: '10',
    });
    await handlePush(device.bag, 'user:reader', {
      pushSeq: '3',
      tables: ['unrelated_notices'],
      checkpoint: '30',
    });
    await handlePush(device.bag, 'user:reader', {
      pushSeq: '4',
      tables: ['moves'],
      rows: {
        moves: [
          {
            id: 'm1',
            fen: 'e4 e5',
            created_at: iso,
            updated_at: iso,
            deleted_at: null,
          },
        ],
      },
      checkpoint: '40',
    });
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
    expect(device.refetches()).toBeGreaterThan(0);
  } finally {
    await device.close();
  }
});
