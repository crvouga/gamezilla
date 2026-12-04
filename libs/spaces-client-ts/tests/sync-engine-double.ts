import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { QuerySubscription } from '@pkgs/sync-engine-client-ts/subscription-runtime';
import type {
  SyncEngine,
  WatchSubscription,
} from '@pkgs/sync-engine-client-ts/sync-engine-port';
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

type Row = Readonly<Record<string, unknown>>;

export type RowSource = {
  readonly rows: () => readonly Row[];
  readonly hydrated: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
};

function isRowsOf<T extends Row>(rows: readonly Row[]): rows is readonly T[] {
  return rows.every((row) => typeof row === 'object');
}

export function watchRows(
  sourceFor: (query: Sql<unknown>) => RowSource
): SyncEngine['watch'] {
  return <T extends Row>(query: Sql<T>): WatchSubscription<readonly T[]> => {
    const source = sourceFor(query);
    return {
      getSnapshot: () => {
        const rows = source.rows();
        if (!isRowsOf<T>(rows))
          throw new TypeError('fake watch rows must be records');
        return rows;
      },
      getHydrated: source.hydrated,
      subscribe: source.subscribe,
    };
  };
}

export function answeredEmpty<T>(): WatchSubscription<readonly T[]> {
  return {
    getSnapshot: () => [],
    getHydrated: () => true,
    subscribe: () => () => undefined,
  };
}

export function settledQuerySubscription(): QuerySubscription {
  return {
    unsubscribe: () => undefined,
    waitForFirstSync: async () => undefined,
  };
}
