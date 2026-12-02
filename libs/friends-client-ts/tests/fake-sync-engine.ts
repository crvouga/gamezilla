import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type {
  SyncEngine,
  WatchSubscription,
} from '@pkgs/sync-engine-client-ts/sync-engine-port';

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

export type Row = Record<string, unknown>;

export function fakeSyncEngine(overrides: Partial<SyncEngine>): SyncEngine {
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

/**
 * A double whose local reads answer through `watch`, which takes any query
 * and answers with plain rows; the rest of the engine is `overrides` over
 * the unused members.
 */
export function fakeRowEngine(
  watch: (query: Sql<Row>) => WatchSubscription<readonly Row[]>,
  overrides: Partial<SyncEngine>
): SyncEngine {
  return Object.assign(fakeSyncEngine(overrides), { watch });
}
