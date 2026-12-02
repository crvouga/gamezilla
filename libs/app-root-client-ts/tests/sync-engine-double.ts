import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import type { MutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';

/** A member no test in this file exercises; calling it fails loudly instead of answering. */
function unused(name: string): () => never {
  return () => {
    throw new Error(`${name} is not used by this test`);
  };
}

/** A complete sync engine whose members all fail when called; a test overrides what it exercises. */
export function syncEngineDouble(
  overrides: Partial<SyncEngine> = {}
): SyncEngine {
  return {
    db: SqlClientImplMockingbirdSqlite.open(),
    watch: unused('watch'),
    openQuery: unused('openQuery'),
    connect: async () => undefined,
    disconnect: async () => undefined,
    clearLocalData: async () => undefined,
    waitForFirstSync: async () => undefined,
    refreshQueries: async () => undefined,
    subscribeQuery: unused('subscribeQuery'),
    subscribeQueries: unused('subscribeQueries'),
    status: {
      getSnapshot: () => INITIAL_SYNC_STATUS,
      subscribe: () => () => undefined,
    },
    mutationOutcome: unused('mutationOutcome'),
    mutationFeedback: unused('mutationFeedback'),
    listRejections: async () => [],
    unheardRefusals: unused('unheardRefusals'),
    pendingMutationCount: async () => 0,
    wakeUploads: () => undefined,
    notifyLocalMutation: () => undefined,
    ensurePush: () => undefined,
    openOperation: unused('openOperation'),
    blobs: { put: unused('blobs.put') },
    cancelUnacceptedMutation: unused('cancelUnacceptedMutation'),
    registerMutationDrain: () => () => undefined,
    ...overrides,
  };
}

export function mutationClientDouble(
  overrides: Partial<MutationClient> = {}
): MutationClient {
  return {
    query: unused('query'),
    mutate: unused('mutate'),
    drain: async () => undefined,
    ...overrides,
  };
}
