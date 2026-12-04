import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';

function unused(name: string): () => never {
  return () => {
    throw new Error(`sync engine ${name} is not used by this test`);
  };
}

const UNUSED_DB: SyncEngine['db'] = {
  connect: unused('db.connect'),
  disconnect: unused('db.disconnect'),
  query: unused('db.query'),
  run: unused('db.run'),
  transaction: unused('db.transaction'),
  prepare: unused('db.prepare'),
};

export function syncEngineDouble(): SyncEngine {
  return {
    db: UNUSED_DB,
    watch: unused('watch'),
    openQuery: unused('openQuery'),
    connect: unused('connect'),
    disconnect: unused('disconnect'),
    clearLocalData: unused('clearLocalData'),
    waitForFirstSync: unused('waitForFirstSync'),
    refreshQueries: unused('refreshQueries'),
    subscribeQuery: unused('subscribeQuery'),
    subscribeQueries: unused('subscribeQueries'),
    status: {
      getSnapshot: unused('status.getSnapshot'),
      subscribe: unused('status.subscribe'),
    },
    mutationOutcome: unused('mutationOutcome'),
    mutationFeedback: unused('mutationFeedback'),
    listRejections: unused('listRejections'),
    unheardRefusals: unused('unheardRefusals'),
    pendingMutationCount: unused('pendingMutationCount'),
    wakeUploads: unused('wakeUploads'),
    notifyLocalMutation: unused('notifyLocalMutation'),
    ensurePush: unused('ensurePush'),
    openOperation: unused('openOperation'),
    blobs: { put: unused('blobs.put') },
    cancelUnacceptedMutation: unused('cancelUnacceptedMutation'),
    registerMutationDrain: unused('registerMutationDrain'),
  };
}
