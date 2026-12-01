import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import { createLocalSyncEngine } from '@pkgs/sync-engine-client-ts/create-local-sync-engine';
import { QUERY_RECONCILE_INTERVAL_MS } from '@pkgs/sync-engine-client-ts/subscription-constants';
import { exampleLocalSchema } from '@pkgs/sync-engine-harness-ts/local-schema';
import { createControllableLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';

const DAY_MS = 86_400_000;

test('an app the platform reports offline sends no queries for a month, then resumes on reconnect', async () => {
  // regression: sync-reconcile-tick-polls-while-offline
  const db = SqlClientImplBunSqlite.openMemory();
  const time = createHarnessClock();
  const control = createControllableLifecycle({ online: true });
  let queriesSent = 0;
  const engine = await createLocalSyncEngine({
    db,
    localSchema: exampleLocalSchema,
    mutationRegistry: {},
    getMutationEnv: () => ({
      actorId: 'alice',
      deviceId: 'device',
      accountId: 'alice',
      isAnon: false,
      now: () => new Date(time.clock.now()),
      createId: () => 'id',
    }),
    getClientId: () => 'device',
    sessionQueries: [{ name: 'notes', params: {} }],
    postQueries: async (requests) => {
      queriesSent += 1;
      return requests.map(() => ({ status: 'not_modified' as const }));
    },
    postMutations: async () => ({
      ok: true,
      serverTimeMs: 0,
      verdicts: [],
      ackSeq: 0,
    }),
    isAuthRevoked: () => false,
    deleteDatabase: async () => undefined,
    now: time.clock.now,
    timers: time.timers,
    createId: () => 'id',
    lifecycle: control.lifecycle,
    reconcileIntervalMs: QUERY_RECONCILE_INTERVAL_MS,
    enableMutationUpload: false,
  });
  try {
    await engine.connect();
    await engine.refreshQueries();
    control.setOnline(false);
    const sentBeforeLeaving = queriesSent;
    for (let day = 0; day < 30; day += 1) {
      time.clock.advance(DAY_MS);
      await Promise.resolve();
    }
    expect(queriesSent).toBe(sentBeforeLeaving);
    control.setOnline(true);
    await engine.refreshQueries();
    expect(queriesSent).toBeGreaterThan(sentBeforeLeaving);
  } finally {
    await engine.disconnect();
    await db.disconnect();
  }
});
