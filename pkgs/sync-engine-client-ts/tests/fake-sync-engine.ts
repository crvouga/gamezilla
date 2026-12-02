import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { fakeSqlClient } from './fake-sql-client';

function unusedMember(): never {
  throw new Error('sync engine member is not used by this test');
}

export function fakeSyncEngine(
  overrides: Partial<SyncEngine> = {}
): SyncEngine {
  return {
    db: fakeSqlClient(),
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
    registerMutationDrain: unusedMember,
    ...overrides,
  };
}
