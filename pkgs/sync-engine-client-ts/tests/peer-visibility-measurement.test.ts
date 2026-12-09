import { afterEach, expect, test } from 'bun:test';
import {
  type Attributes,
  type Meter,
  type MeterProvider,
  metrics,
} from '@opentelemetry/api';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { installSyncPerformance } from '@pkgs/observability-root-shared-ts/metric-contract';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import {
  commitPendingPushSeqs,
  handlePush,
} from '@pkgs/sync-engine-client-ts/attach-push-handle';
import { migrateLocalSchema } from '@pkgs/sync-engine-client-ts/local-schema-migrate';
import { createPushSubscriptions } from '@pkgs/sync-engine-client-ts/push-subscriptions';
import { SubscriptionRuntime } from '@pkgs/sync-engine-client-ts/subscription-runtime';
import { createTableChangeBus } from '@pkgs/sync-engine-client-ts/table-change-bus';
import { readLastPushSeq } from '@pkgs/sync-engine-shared-ts/push-applied';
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

const movesSchema = registerTables([
  defineTable({
    domain: 'moves',
    name: 'moves',
    columns: { fen: 'text' },
  }),
]);

const movesQuery: QueryDef<unknown> = {
  storage: 'entities',
  authority: 'server',
  name: 'activeMoves',
  hydrates: ['moves'],
  run: async () => ({ moves: [] }),
};

async function openMovesDb() {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await migrateLocalSchema(db, {
    domainSchema: movesSchema,
    cacheTableNames: ['moves'],
  });
  return db;
}

function movesMergeDeps(db: SqlClientImplMockingbirdSqlite, now: () => number) {
  return {
    db,
    registry: {},
    env: {
      actorId: 'reader',
      deviceId: 'phone',
      accountId: 'reader',
      isAnon: false,
      now: () => new Date(now()),
      createId: () => 'id-1',
    },
    bus: createTableChangeBus(),
    clientId: 'phone',
  };
}

async function fanoutHearingDevice() {
  const { clock, timers } = createHarnessClock({ startMs: 0 });
  const stop = installSyncPerformance(clock.now, {
    timers,
    cohort: () => 'foreground',
  });
  const db = await openMovesDb();
  const mergeDeps = movesMergeDeps(db, clock.now);
  let refetches = 0;
  const runtime = new SubscriptionRuntime({
    actorId: () => 'reader',
    db,
    queryRegistry: { activeMoves: movesQuery },
    postQueries: async () => {
      refetches += 1;
      return [];
    },
    getMergeDeps: () => mergeDeps,
    onError: unexpectedCall,
    onSynced: () => undefined,
    timers,
    coalesceMs: 0,
    reconcileIntervalMs: 0,
  });
  runtime.subscribe({ name: 'activeMoves', params: {} });
  const activeScope = runtime.listActive()[0]?.scope;
  if (activeScope === undefined) throw new Error('expected active scope');
  const bag = createPushSubscriptions({
    pubsub,
    runtime,
    queryRegistry: { activeMoves: movesQuery },
    getChannelsCtx: () => ({ actorId: 'reader' }),
    remakePubSub: () => pubsub,
    db,
    timers,
    now: clock.now,
    rowImageFanout: true,
    getMergeDeps: () => mergeDeps,
  });
  bag.topicToScopes.set('user:reader', new Set([activeScope]));
  return {
    clock,
    db,
    bag,
    refetches: () => refetches,
    cleanup: async () => {
      stop();
      await db.disconnect();
    },
  };
}

test('a contiguous push for an unsubscribed table keeps row-image fanout contiguous for the next peer change', async () => {
  const outcomes = peerOutcomes();
  const h = await fanoutHearingDevice();
  try {
    await handlePush(h.bag, 'user:reader', {
      pushSeq: '1',
      tables: ['moves'],
      rows: {
        moves: [
          {
            id: 'm1',
            fen: 'pos-1',
            created_at: '2026-01-01T00:00:00.000Z',
            updated_at: '2026-01-01T00:00:00.000Z',
            deleted_at: null,
          },
        ],
      },
    });
    await handlePush(h.bag, 'user:reader', {
      pushSeq: '2',
      tables: ['notifications'],
    });
    await handlePush(h.bag, 'user:reader', {
      pushSeq: '3',
      tables: ['moves'],
      rows: {
        moves: [
          {
            id: 'm1',
            fen: 'pos-2',
            created_at: '2026-01-01T00:00:00.000Z',
            updated_at: '2026-01-01T00:00:01.000Z',
            deleted_at: null,
          },
        ],
      },
    });
    expect(h.bag.pendingTopicPushSeqs.size).toBe(0);
    expect(h.refetches()).toBe(0);
    expect(
      outcomes.map((o) => [o['app.sync.target'], o['app.outcome']])
    ).toEqual([
      ['peer-fast', 'good'],
      ['peer-tail', 'good'],
      ['peer-fast', 'good'],
      ['peer-tail', 'good'],
    ]);
  } finally {
    await h.cleanup();
  }
});

test('a non-contiguous push for an unsubscribed table does not mask a dropped push sequence', async () => {
  const h = await fanoutHearingDevice();
  try {
    await handlePush(h.bag, 'user:reader', {
      pushSeq: '1',
      tables: ['moves'],
      rows: {
        moves: [
          {
            id: 'm1',
            fen: 'pos-1',
            created_at: '2026-01-01T00:00:00.000Z',
            updated_at: '2026-01-01T00:00:00.000Z',
            deleted_at: null,
          },
        ],
      },
    });
    await handlePush(h.bag, 'user:reader', {
      pushSeq: '3',
      tables: ['notifications'],
    });
    expect(
      await readLastPushSeq(h.db, 'user:reader', { now: h.clock.now })
    ).toBe('1');
  } finally {
    await h.cleanup();
  }
});
