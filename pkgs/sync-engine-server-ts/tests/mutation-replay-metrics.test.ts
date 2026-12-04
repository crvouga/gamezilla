import { afterEach, expect, test } from 'bun:test';
import { context, metrics, propagation, trace } from '@opentelemetry/api';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
} from '@opentelemetry/sdk-metrics';
import {
  AlwaysOffSampler,
  InMemorySpanExporter,
} from '@opentelemetry/sdk-trace-base';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { createWorkerTelemetry } from '@pkgs/observability-root-server-ts/worker-worker';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import { createSyncApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';

afterEach(() => {
  metrics.disable();
  trace.disable();
  propagation.disable();
  context.disable();
});

const AT = '2026-09-01T12:00:00.000Z';

function upload(id: string, name: string) {
  return {
    mutations: [
      {
        id,
        name,
        args: '{}',
        clientId: 'alice-phone',
        seq: Number(id.replace(/\D/g, '')),
        createdAt: AT,
        originTraceparent: null,
      },
    ],
  };
}

function openTelemetry(exporter: InMemoryMetricExporter) {
  return createWorkerTelemetry({
    serviceName: 'replay-test',
    serviceVersion: '1',
    environment: 'test',
    buildSha: 'abc',
    exporter: new InMemorySpanExporter(),
    sampler: new AlwaysOffSampler(),
    metricExporter: exporter,
  });
}

function replayCounts(exporter: InMemoryMetricExporter) {
  const counted = exporter
    .getMetrics()
    .flatMap((r) => r.scopeMetrics.flatMap((s) => s.metrics))
    .find((m) => m.descriptor.name === 'sync.mutation.replays');
  return Object.fromEntries(
    (counted?.dataPoints ?? []).map((p) => [
      String(p.attributes['app.mutation.outcome']),
      p.value,
    ])
  );
}

function replayApp(
  db: SqlClient,
  mutations: ReturnType<typeof mutationRegistry>
) {
  let ids = 0;
  return createSyncApp({
    resolveAuth: async () => ({
      actorId: 'alice',
      deviceId: 'alice-phone',
      accountId: 'alice',
      isAnon: false,
    }),
    getSql: () => db,
    queries: {},
    mutations,
    now: () => 1_790_000_000_000,
    createId: () => `id-${++ids}`,
  });
}

function postMutations(app: ReturnType<typeof replayApp>, body: unknown) {
  return app.request('http://example.test/mutations', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
    },
    body: JSON.stringify(body),
  });
}

// regression: mutation-replay-outcome-uncounted
test('every replay is counted by what became of it, and a failure is the server own', async () => {
  const exporter = new InMemoryMetricExporter(
    AggregationTemporality.CUMULATIVE
  );
  const runtime = openTelemetry(exporter);
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  try {
    await reconcileSqliteSchema(db, syncEngineServerSchema);
    const save = defineMutation({
      name: 'save',
      args: z.object({}),
      async run() {},
    });
    const deny = defineMutation({
      name: 'deny',
      args: z.object({}),
      async run() {
        throw new MutationError('not_granted', 'Not allowed.');
      },
    });
    const crash = defineMutation({
      name: 'crash',
      args: z.object({}),
      async run() {
        throw new Error('could not serialize access due to concurrent update');
      },
    });
    const app = replayApp(db, mutationRegistry([save, deny, crash]));
    await postMutations(app, upload('m1', 'save'));
    await postMutations(app, upload('m1', 'save'));
    await postMutations(app, upload('m2', 'deny'));
    await Promise.resolve(postMutations(app, upload('m3', 'crash'))).catch(
      () => undefined
    );
    await runtime.forceFlush();
    expect(replayCounts(exporter)).toEqual({
      applied: 1,
      duplicate: 1,
      rejected: 1,
      failed: 1,
    });
  } finally {
    await db.disconnect();
    await runtime.shutdown();
  }
});

// regression: mutation-replay-conflict-counted-failed
test('a write saved after the server retried a lost race is counted once, as saved', async () => {
  const exporter = new InMemoryMetricExporter(
    AggregationTemporality.CUMULATIVE
  );
  const runtime = openTelemetry(exporter);
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  try {
    await reconcileSqliteSchema(db, syncEngineServerSchema);
    let races = 0;
    const save = defineMutation({
      name: 'save',
      args: z.object({}),
      async run() {},
    });
    const race = defineMutation({
      name: 'race',
      args: z.object({}),
      async run() {
        races += 1;
        if (races === 1)
          throw Object.assign(
            new Error('could not serialize access due to concurrent update'),
            { code: '40001' }
          );
      },
    });
    const app = replayApp(db, mutationRegistry([save, race]));
    const response = await postMutations(app, {
      mutations: [
        ...upload('m1', 'save').mutations,
        ...upload('m2', 'race').mutations,
      ],
    });
    expect(response.status).toBe(200);
    expect(races).toBe(2);
    await runtime.forceFlush();
    expect(replayCounts(exporter)).toEqual({ applied: 2 });
  } finally {
    await db.disconnect();
    await runtime.shutdown();
  }
});
