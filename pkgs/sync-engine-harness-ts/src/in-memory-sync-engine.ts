import { Database } from 'bun:sqlite';

import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import { assertSqlIdentifier } from '@pkgs/sql-root-shared-ts/assert-sql-identifier';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import type { LocalDomainSchema } from '@pkgs/sync-engine-client-ts/local-schema-migrate';
import type { MutationFeedback } from '@pkgs/sync-engine-client-ts/mutation-status';
import type { WatchSqlHandle } from '@pkgs/sync-engine-client-ts/shared-watch-registry';
import { createSharedWatchRegistry } from '@pkgs/sync-engine-client-ts/shared-watch-registry';
import { createSubscribeQueries } from '@pkgs/sync-engine-client-ts/subscribe-queries';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import type {
  SyncEngineStatus,
  SyncStatusSubscription,
} from '@pkgs/sync-engine-client-ts/sync-status';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import type { WriteRefusal } from '@pkgs/sync-engine-client-ts/write-outcome-reads';
import type {
  ObservableQuery,
  QueryParams,
  QueryValue,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import { describeQuery } from '@pkgs/sync-engine-snapshots-client-ts/describe-query';
import type {
  QueryState,
  QueryWatch,
} from '@pkgs/sync-engine-snapshots-client-ts/query-state';

function createStatusStore(): {
  readonly status: SyncStatusSubscription;
  setStatus: (
    next: Omit<SyncEngineStatus, 'hasEverSynced' | 'lastSyncedAtMs'>
  ) => void;
  resetEverSynced: () => void;
} {
  let status: SyncEngineStatus = { ...INITIAL_SYNC_STATUS };
  let hasEverSynced = false;
  const listeners = new Set<(s: SyncEngineStatus) => void>();

  const publish = (
    next: Omit<SyncEngineStatus, 'hasEverSynced' | 'lastSyncedAtMs'>
  ): void => {
    if (next.hasSynced) {
      hasEverSynced = true;
    }
    status = { ...next, hasEverSynced, lastSyncedAtMs: null };
    for (const listener of listeners) {
      listener(status);
    }
  };

  return {
    status: {
      getSnapshot: () => status,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    setStatus: publish,
    resetEverSynced: () => {
      hasEverSynced = false;
    },
  };
}

async function migrateTables(
  db: SqlClient,
  schema: LocalDomainSchema
): Promise<void> {
  await reconcileSqliteSchema(db, schema.domainSchema);
}

function createEventDrivenWatchSql(
  db: SqlClient,
  query: Sql<Record<string, unknown>>,
  onWrite: (refresh: () => void) => () => void
): WatchSqlHandle {
  let snapshot: readonly Record<string, unknown>[] = [];
  let hydrated = false;
  const listeners = new Set<() => void>();

  const refresh = (): void => {
    void db.query(query).then((rows) => {
      snapshot = rows;
      hydrated = true;
      for (const listener of listeners) {
        listener();
      }
    });
  };

  refresh();
  const disposeWrite = onWrite(refresh);

  return {
    getSnapshot: () => snapshot,
    getHydrated: () => hydrated,
    subscribe: (listener) => {
      listeners.add(listener);
      if (hydrated) {
        listener();
      }
      return () => {
        listeners.delete(listener);
      };
    },
    close: () => {
      disposeWrite();
      listeners.clear();
    },
  };
}

function wrapSqlClientWithWriteNotify(
  db: SqlClient,
  notify: () => void
): SqlClient {
  return {
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    query: (query) => db.query(query),
    prepare: (query) => db.prepare(query),
    run: async (query) => {
      const result = await db.run(query);
      notify();
      return result;
    },
    transaction: async (fn) => {
      const result = await db.transaction(async (tx) => fn(tx));
      notify();
      return result;
    },
  };
}

export type InMemorySyncEngineOptions = {
  readonly schema: LocalDomainSchema;
};

function createImmediateQuerySubscription(): SyncEngine['subscribeQuery'] {
  return () => ({
    unsubscribe: () => undefined,
    waitForFirstSync: () => Promise.resolve(),
  });
}

function createWriteNotifier(): {
  readonly listeners: Set<() => void>;
  readonly notify: () => void;
} {
  const listeners = new Set<() => void>();
  return {
    listeners,
    notify: (): void => {
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

function createInMemoryConnection(
  db: SqlClient,
  setStatus: ReturnType<typeof createStatusStore>['setStatus']
): Pick<SyncEngine, 'connect' | 'disconnect' | 'waitForFirstSync'> {
  return {
    connect: async () => {
      await db.connect();
      setStatus({
        connection: 'connected',
        online: true,
        hasSynced: true,
        lastError: null,
        upgradeRequired: false,
      });
    },
    disconnect: async () => {
      await db.disconnect();
      setStatus({
        connection: 'disconnected',
        online: INITIAL_SYNC_STATUS.online,
        hasSynced: INITIAL_SYNC_STATUS.hasSynced,
        lastError: INITIAL_SYNC_STATUS.lastError,
        upgradeRequired: INITIAL_SYNC_STATUS.upgradeRequired,
      });
    },
    waitForFirstSync: async () => {
      setStatus({
        connection: 'connected',
        online: true,
        hasSynced: true,
        lastError: null,
        upgradeRequired: false,
      });
    },
  };
}

function createInMemoryClearLocalData(args: {
  readonly db: SqlClient;
  readonly schema: LocalDomainSchema;
  readonly setStatus: ReturnType<typeof createStatusStore>['setStatus'];
  readonly resetEverSynced: () => void;
}): SyncEngine['clearLocalData'] {
  return async () => {
    for (const name of args.schema.cacheTableNames) {
      assertSqlIdentifier(name, 'Invalid sync table name', { name });
      await args.db.run(sql<void>`DELETE FROM ${raw(name)}`);
    }
    args.resetEverSynced();
    args.setStatus({
      connection: 'connected',
      online: true,
      hasSynced: false,
      lastError: null,
      upgradeRequired: false,
    });
  };
}

function isQueryRows<D extends ObservableQuery>(
  value: unknown
): value is QueryValue<D> {
  return (
    Array.isArray(value) &&
    value.every((row) => typeof row === 'object' && row !== null)
  );
}

function openInMemoryQuery(
  watchRegistry: ReturnType<typeof createSharedWatchRegistry>
): SyncEngine['openQuery'] {
  return <D extends ObservableQuery>(
    def: D,
    params: QueryParams<D>
  ): QueryWatch<QueryValue<D>> => {
    const read = describeQuery(def).read;
    const absent: QueryState<never> = {
      availability: 'not_downloaded',
      sync: { kind: 'synced' },
    };
    if (read === null)
      return { getSnapshot: () => absent, subscribe: () => () => undefined };
    const rows = watchRegistry.watch(read(params));
    return {
      getSnapshot: (): QueryState<QueryValue<D>> => {
        if (!rows.getHydrated()) return { availability: 'reading' };
        const value: unknown = rows.getSnapshot();
        if (!isQueryRows<D>(value)) return { availability: 'reading' };
        return {
          availability: 'available',
          value,
          freshness: {
            validatedAtMs: 0,
            ageMs: 0,
            sourceAsOfMs: null,
            status: 'fresh',
          },
          sync: { kind: 'synced' },
          pendingWrites: 0,
        };
      },
      subscribe: rows.subscribe,
    };
  };
}

function createInMemoryWatches(
  watchRegistry: ReturnType<typeof createSharedWatchRegistry>
): Pick<SyncEngine, 'openQuery' | 'mutationFeedback' | 'unheardRefusals'> {
  return {
    openQuery: openInMemoryQuery(watchRegistry),
    mutationFeedback: () =>
      watchRegistry.watch(
        sql<MutationFeedback>`SELECT NULL AS "mutationId" WHERE false`
      ),
    unheardRefusals: () =>
      watchRegistry.watch(
        sql<WriteRefusal>`SELECT NULL AS "mutationId" WHERE false`
      ),
  };
}

export async function createInMemorySyncEngine(
  options: InMemorySyncEngineOptions
): Promise<SyncEngine> {
  const sqliteDb = new Database(':memory:');
  const rawDb = new SqlClientImplBunSqlite(sqliteDb);
  await migrateTables(rawDb, options.schema);
  const { status, setStatus, resetEverSynced } = createStatusStore();

  const writes = createWriteNotifier();
  const db = wrapSqlClientWithWriteNotify(rawDb, writes.notify);

  const watchRegistry = createSharedWatchRegistry((query) =>
    createEventDrivenWatchSql(db, query, (refresh) => {
      writes.listeners.add(refresh);
      return () => {
        writes.listeners.delete(refresh);
      };
    })
  );

  return {
    db,
    watch: <T extends Record<string, unknown>>(query: Sql<T>) =>
      watchRegistry.watch(query),
    ...createInMemoryWatches(watchRegistry),
    ...createInMemoryConnection(db, setStatus),
    clearLocalData: createInMemoryClearLocalData({
      db,
      schema: options.schema,
      setStatus,
      resetEverSynced,
    }),
    refreshQueries: async () => undefined,
    subscribeQuery: createImmediateQuerySubscription(),
    subscribeQueries: createSubscribeQueries(
      createImmediateQuerySubscription()
    ),
    status,
    mutationOutcome: async () => 'confirmed',
    listRejections: async () => [],
    pendingMutationCount: async () => 0,
    wakeUploads: () => undefined,
    notifyLocalMutation: () => undefined,
    registerMutationDrain: () => () => undefined,
    ensurePush: () => undefined,
  };
}
