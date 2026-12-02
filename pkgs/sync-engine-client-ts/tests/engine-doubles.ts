import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { MergeApplierDeps } from '@pkgs/sync-engine-client-ts/merge';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';

/** A member the test does not reach: if it is called, the test fails loudly. */
export function unexpectedCall(): never {
  throw new Error('test double: this member was not expected to be called');
}

const settled = async (): Promise<void> => undefined;

/**
 * An SQL client that answers no rows and reports every write as applied. Only
 * `query`, `run` and `disconnect` are reachable; transactions and prepared
 * statements are not part of this double.
 */
export function emptySql(onRun: () => Promise<void> = settled): SqlClient {
  return {
    connect: unexpectedCall,
    disconnect: settled,
    query: async () => [],
    run: async () => {
      await onRun();
      return { changes: 1, lastInsertRowid: 0 };
    },
    transaction: unexpectedCall,
    prepare: unexpectedCall,
  };
}

/** Merge dependencies over `db` with an inert table-change bus. */
export function mergeDepsDouble(db: SqlClient): MergeApplierDeps {
  return {
    db,
    registry: {},
    clientId: 'device',
    bus: { subscribe: () => () => undefined, emit: () => undefined },
    env: {
      actorId: 'actor',
      deviceId: 'device',
      accountId: null,
      isAnon: true,
      now: () => new Date(0),
      createId: unexpectedCall,
    },
  };
}

/** A sync engine whose only reachable members are its database and disconnect. */
export function syncEngineDouble(options: {
  readonly db?: SqlClient;
  readonly disconnect?: () => Promise<void>;
}): SyncEngine {
  return {
    db: options.db ?? emptySql(),
    watch: unexpectedCall,
    openQuery: unexpectedCall,
    connect: unexpectedCall,
    disconnect: options.disconnect ?? settled,
    clearLocalData: unexpectedCall,
    waitForFirstSync: unexpectedCall,
    refreshQueries: unexpectedCall,
    subscribeQuery: unexpectedCall,
    subscribeQueries: unexpectedCall,
    status: { getSnapshot: unexpectedCall, subscribe: unexpectedCall },
    mutationOutcome: unexpectedCall,
    mutationFeedback: unexpectedCall,
    openOperation: unexpectedCall,
    listRejections: unexpectedCall,
    unheardRefusals: unexpectedCall,
    pendingMutationCount: unexpectedCall,
    blobs: { put: unexpectedCall },
    cancelUnacceptedMutation: unexpectedCall,
    wakeUploads: unexpectedCall,
    notifyLocalMutation: unexpectedCall,
    ensurePush: unexpectedCall,
    registerMutationDrain: unexpectedCall,
  };
}
