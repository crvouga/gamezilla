import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import { createLocalSyncEngine } from '@pkgs/sync-engine-client-ts/create-local-sync-engine';
import { LOCAL_WRITE_CAPTURE } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import { syncEngineLocalSchema } from '@pkgs/sync-engine-shared-ts/tables';

test('a new engine has the write code loaded, so no first write waits to download it', async () => {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  const time = createHarnessClock();
  const engine = await createLocalSyncEngine({
    db,
    localSchema: { domainSchema: syncEngineLocalSchema, cacheTableNames: [] },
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
    sessionQueries: [],
    postQueries: async (requests) =>
      requests.map(() => ({ status: 'not_modified' as const })),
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
    reconcileIntervalMs: 0,
    enableMutationUpload: false,
  });
  try {
    expect(LOCAL_WRITE_CAPTURE.peek()).toBeDefined();
  } finally {
    await engine.disconnect();
    await db.disconnect();
  }
});
