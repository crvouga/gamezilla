import type { SyncEngine } from '../src/sync-engine-port';

function unusedMember(): never {
  throw new Error('sync engine member is not used by this test');
}

type Db = SyncEngine['db'];

function unusedDb(): Db {
  const client: Db = {
    connect: async () => undefined,
    disconnect: async () => undefined,
    query: async () => [],
    run: async () => ({ changes: 1, lastInsertRowid: 0 }),
    transaction: (body) => body(client),
    prepare: unusedMember,
  };
  return client;
}

/**
 * A sync engine whose every member throws when called, except the ones a
 * test overrides. Tests that only exercise a few members pass those members
 * as `overrides` instead of casting a partial object to the full port.
 */
export function unusedSyncEngine(overrides: Partial<SyncEngine>): SyncEngine {
  return {
    db: unusedDb(),
    watch: unusedMember,
    openQuery: unusedMember,
    connect: async () => undefined,
    disconnect: async () => undefined,
    clearLocalData: async () => undefined,
    waitForFirstSync: async () => undefined,
    refreshQueries: async () => undefined,
    subscribeQuery: unusedMember,
    subscribeQueries: unusedMember,
    status: { getSnapshot: unusedMember, subscribe: unusedMember },
    mutationOutcome: unusedMember,
    mutationFeedback: unusedMember,
    listRejections: unusedMember,
    unheardRefusals: unusedMember,
    pendingMutationCount: unusedMember,
    wakeUploads: () => undefined,
    notifyLocalMutation: () => undefined,
    ensurePush: () => undefined,
    openOperation: unusedMember,
    blobs: { put: unusedMember },
    cancelUnacceptedMutation: unusedMember,
    registerMutationDrain: unusedMember,
    ...overrides,
  };
}
