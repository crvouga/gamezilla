import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';

function unused(name: string): () => never {
  return () => {
    throw new Error(`${name} is not used by this test`);
  };
}

const unusedDb: SyncEngine['db'] = {
  connect: unused('db.connect'),
  disconnect: unused('db.disconnect'),
  query: unused('db.query'),
  run: unused('db.run'),
  transaction: unused('db.transaction'),
  prepare: unused('db.prepare'),
};

export function syncEngineDouble(
  overrides: Partial<SyncEngine> = {}
): SyncEngine {
  return {
    db: unusedDb,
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
