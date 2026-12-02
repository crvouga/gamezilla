import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type {
  MutationEnv,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';
import { withFrameworkMutations } from '@pkgs/sync-engine-shared-ts/with-framework-mutations';
import type { ScheduleNotify } from './sql-watch';
import { createSqlWatch } from './sql-watch';
import { createTableChangeBus } from './table-change-bus';
import { writeOutcomeReads } from './write-outcome-reads';
import '@pkgs/sync-engine-shared-ts/tiger-invariants';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { AppLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import { isSqliteClosedError } from '@pkgs/sync-engine-shared-ts/is-pubsub-closed-error';
import type { QueryObservers } from '@pkgs/sync-engine-snapshots-client-ts/query-observer';
import { createEngineObservers } from '@pkgs/sync-engine-snapshots-client-ts/query-observer';
import type { RetentionLimits } from '@pkgs/sync-engine-snapshots-client-ts/result-retention';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { SyncEnginePushOptions } from './attach-configured-push';
import { attachPushIfConfigured, detachPush } from './attach-configured-push';
import { bindSyncConnectivity } from './bind-sync-connectivity';
import { seedLastSyncedAt } from './last-synced';
import type {
  LocalDomainSchema,
  LocalMigratePhase,
} from './local-schema-migrate';
import { clearLocalCache, migrateLocalSchema } from './local-schema-migrate';
import type { LocalSyncStatusStore } from './local-sync-status';
import { createLocalSyncStatusStore } from './local-sync-status';
import { reapplyPendingAfterWipe } from './merge';
import type {
  MutationUploadResult,
  MutationUploadRow,
} from './mutation-upload-queue';
import { MutationUploadQueue } from './mutation-upload-queue';
import { createOnlineOnlyRefusal } from './online-only-refusal';
import type { OutboundLiveBuffer } from './optimistic-fanout';
import {
  createOutboundLiveBuffer,
  relayLocalMutationFanout,
} from './optimistic-fanout';
import {
  bindRecoveryScopes,
  createRecoveryObservation,
} from './recovery-observation';
import { createSharedWatchRegistry } from './shared-watch-registry';
import { createSubscribeQueries } from './subscribe-queries';
import type {
  QueryRequest,
  QuerySubscription,
  QuerySubscriptionSpec,
} from './subscription-runtime';
import { SubscriptionRuntime } from './subscription-runtime';
import type { SyncEngine } from './sync-engine-port';
import { SyncApiAuthError } from './sync-http-client';
import {
  createSyncReachability,
  type SyncReachability,
} from './sync-reachability';
import {
  createTableChangeSqlClient,
  relayExternalDbChanges,
} from './table-change-sql-client';

export type CreateLocalSyncEngineOptions = {
  readonly db: SqlClient;
  readonly localSchema: LocalDomainSchema;
  readonly mutationRegistry: MutationRegistry;
  readonly getMutationEnv: () => MutationEnv;
  readonly getClientId: () => string;
  readonly sessionQueries: readonly QuerySubscriptionSpec[];
  readonly postQueries: (
    requests: readonly QueryRequest[]
  ) => Promise<readonly QueryResponse[]>;
  readonly postMutations: (
    mutations: readonly MutationUploadRow[]
  ) => Promise<MutationUploadResult>;
  readonly isAuthRevoked: (error: unknown) => boolean;
  readonly deleteDatabase: () => Promise<void>;
  readonly push?: SyncEnginePushOptions;
  readonly queryRegistry?: QueryRegistry;
  readonly lifecycle?: AppLifecycle;
  readonly now: () => number;
  readonly timers: Timers;
  readonly createId: CreateId;
  readonly random?: () => number;
  readonly reconcileIntervalMs?: number;
  readonly schemaEpoch?: number;
  readonly waitUntilAvailable?: (signal?: AbortSignal | null) => Promise<void>;
  readonly onLocalMigratePhase?: (
    phase: LocalMigratePhase
  ) => void | Promise<void>;
  readonly subscribeExternalDbChanged?: (listener: () => void) => () => void;
  readonly enableMutationUpload?: boolean;
  readonly scheduleNotify?: ScheduleNotify;
  readonly retention?: RetentionLimits;
};

type LocalEngineState = {
  readonly options: CreateLocalSyncEngineOptions;
  readonly bus: ReturnType<typeof createTableChangeBus>;
  readonly appDb: SqlClient;
  readonly status: LocalSyncStatusStore;
  readonly reachability: SyncReachability;
  readonly recovery: ReturnType<typeof createRecoveryObservation>;
  readonly runtime: SubscriptionRuntime;
  readonly uploadQueue: MutationUploadQueue;
  readonly watches: ReturnType<typeof createSharedWatchRegistry>;
  readonly observers: QueryObservers;
  readonly sessionHandles: readonly QuerySubscription[];
  readonly outboundLive: OutboundLiveBuffer | null;
  connected: boolean;
  disconnectGeneration: number;
  revokePromise: Promise<void> | null;
  disposePush: (() => void) | null;
  refreshTopics: (() => void) | null;
  disposeExternalDbChanged: (() => void) | null;
  disposeConnectivity: (() => void) | null;
  pushPubSub: PubSub | null;
  readonly mutationDrains: Set<() => Promise<void>>;
};

type LocalEngineStateRef = { current: LocalEngineState | null };

function readState(ref: LocalEngineStateRef): LocalEngineState {
  assert.defined(ref.current, 'Local sync engine not initialized');
  return ref.current;
}

function mergeDeps(state: Pick<LocalEngineState, 'options' | 'bus'>) {
  return {
    db: state.options.db,
    registry: state.options.mutationRegistry,
    env: state.options.getMutationEnv(),
    bus: state.bus,
    clientId: state.options.getClientId(),
  };
}

function handleError(state: LocalEngineState, error: unknown): void {
  if (state.options.isAuthRevoked(error)) {
    state.revokePromise ??= revokeDatabase(state)
      .catch((error) => handleError(state, error))
      .finally(() => {
        state.revokePromise = null;
      });
    void state.revokePromise;
    return;
  }
  if (error instanceof SyncApiAuthError && error.reason === 'expired') {
    return;
  }
  state.reachability.failed(error);
}

function engineError(ref: LocalEngineStateRef) {
  return (error: unknown) => handleError(readState(ref), error);
}

function createUploadQueue(
  options: CreateLocalSyncEngineOptions,
  bus: ReturnType<typeof createTableChangeBus>,
  stateRef: LocalEngineStateRef
): MutationUploadQueue {
  return new MutationUploadQueue({
    db: options.db,
    bus,
    clientId: options.getClientId,
    postBatch: options.postMutations,
    lifecycle: options.lifecycle,
    onAckFence: () => {
      const state = readState(stateRef);
      state.runtime.bumpGenerations();
      state.refreshTopics?.();
    },
    onRejected: () => readState(stateRef).runtime.wakeAllAndDrain(),
    onCommitted: (ids, requiresRepair) => {
      const state = readState(stateRef);
      state.reachability.answered();
      state.recovery.acknowledged(ids, requiresRepair);
    },
    onError: (error) => handleError(readState(stateRef), error),
    timers: options.timers,
    now: options.now,
    ...(options.random !== undefined ? { random: options.random } : {}),
    ...(options.waitUntilAvailable !== undefined
      ? { waitUntilAvailable: options.waitUntilAvailable }
      : {}),
  });
}

function createRuntime(
  options: CreateLocalSyncEngineOptions,
  stateRef: LocalEngineStateRef,
  reachability: SyncReachability
): SubscriptionRuntime {
  const registry = options.queryRegistry ?? options.push?.queryRegistry;
  return new SubscriptionRuntime({
    onSweepStarted: (scopes) =>
      readState(stateRef).recovery.scopesStarted(scopes),
    onScopeSettled: (scope) => readState(stateRef).recovery.scopeSettled(scope),
    db: options.db,
    postQueries: options.postQueries,
    ...(registry === undefined ? {} : { queryRegistry: registry }),
    ...(options.lifecycle !== undefined
      ? { lifecycle: options.lifecycle }
      : {}),
    timers: options.timers,
    ...(options.reconcileIntervalMs !== undefined
      ? { reconcileIntervalMs: options.reconcileIntervalMs }
      : {}),
    getMergeDeps: () => mergeDeps(readState(stateRef)),
    onError: (error) => handleError(readState(stateRef), error),
    onSynced: reachability.synced,
    actorId: () => options.getMutationEnv().actorId,
    ...(options.retention !== undefined
      ? { retention: options.retention }
      : {}),
  });
}

function createWatches(
  options: CreateLocalSyncEngineOptions,
  appDb: SqlClient,
  bus: LocalEngineState['bus']
): ReturnType<typeof createSharedWatchRegistry> {
  return createSharedWatchRegistry((query) =>
    createSqlWatch({
      db: appDb,
      bus,
      query,
      timers: options.timers,
      ...(options.scheduleNotify === undefined
        ? {}
        : { scheduleNotify: options.scheduleNotify }),
    })
  );
}

function createState(
  options: CreateLocalSyncEngineOptions,
  bus: LocalEngineState['bus']
): LocalEngineState {
  const appDb = createTableChangeSqlClient(options.db, bus);
  const status = createLocalSyncStatusStore();
  const stateRef: LocalEngineStateRef = { current: null };
  const reachability = createSyncReachability({
    status,
    isOnline: () => options.lifecycle?.isOnline() ?? true,
    now: options.now,
    timers: options.timers,
    ...createOnlineOnlyRefusal(options, bus, engineError(stateRef)),
  });
  status.patch({ online: options.lifecycle?.isOnline() ?? true });
  const runtime = createRuntime(options, stateRef, reachability);
  const watches = createWatches(options, appDb, bus);
  const observers = createEngineObservers({
    db: options.db,
    runtime,
    watch: (query) => watches.watch(query),
    status: status.status,
    now: options.now,
    timers: options.timers,
    actorId: () => options.getMutationEnv().actorId,
    onError: (error) => handleError(readState(stateRef), error),
  });
  const sessionHandles = options.sessionQueries.map((spec) =>
    runtime.subscribe({ ...spec, settleOnNetworkError: true })
  );
  const uploadQueue = createUploadQueue(options, bus, stateRef);
  bus.subscribe((tables) => {
    if (tables.has('sync_engine_mutations')) uploadQueue.wake();
  });
  const bufferOutbound = options.push?.bufferOutboundLive === true;
  const disposeExternalDbChanged = relayExternalDbChanges({
    subscribe: options.subscribeExternalDbChanged,
    bus,
    tables: [
      ...options.localSchema.cacheTableNames,
      'sync_engine_mutations',
      'sync_engine_scope_meta',
      'sync_engine_write_rejections',
    ],
  });
  const state: LocalEngineState = {
    options,
    bus,
    appDb,
    mutationDrains: new Set(),
    status,
    reachability,
    recovery: createRecoveryObservation(options.db, options.getClientId, {
      timers: options.timers,
      uploadsLocally: options.enableMutationUpload !== false,
    }),
    runtime,
    uploadQueue,
    watches,
    observers,
    sessionHandles,
    outboundLive: bufferOutbound ? createOutboundLiveBuffer() : null,
    connected: false,
    disconnectGeneration: 0,
    revokePromise: null,
    disposePush: null,
    refreshTopics: null,
    pushPubSub: null,
    disposeExternalDbChanged,
    disposeConnectivity: null,
  };
  stateRef.current = state;
  bindRecoveryScopes(state.runtime, state.recovery);
  return state;
}

async function connectState(state: LocalEngineState): Promise<void> {
  state.disposeConnectivity ??= bindSyncConnectivity(
    state.options.lifecycle,
    state.status,
    (online) =>
      online
        ? state.recovery.start(
            state.runtime.listActive().map((entry) => entry.scope)
          )
        : state.recovery.cancel()
  );
  if (state.connected) {
    state.uploadQueue.wake();
    state.refreshTopics?.();
    state.runtime.wakeAll();
    return;
  }
  if (
    state.status.status.getSnapshot().hasEverSynced &&
    (state.options.lifecycle?.isOnline() ?? true)
  )
    state.recovery.start(
      state.runtime.listActive().map((entry) => entry.scope)
    );
  state.connected = true;
  state.status.patch({
    connection: 'connecting',
    online: state.options.lifecycle?.isOnline() ?? true,
    lastError: null,
  });
  await seedLastSyncedAt({
    db: state.options.db,
    known: () => state.status.status.getSnapshot().lastSyncedAtMs,
    apply: (lastSyncedAtMs) => state.status.patch({ lastSyncedAtMs }),
  });
  if (!state.connected) return;
  if (state.options.enableMutationUpload !== false) {
    state.uploadQueue.start();
  }
  state.runtime.start();
  await attachPushIfConfigured(state, () => mergeDeps(state));
  if (state.connected) state.status.patch({ connection: 'syncing' });
}

async function stopSyncWork(state: LocalEngineState): Promise<void> {
  state.recovery.cancel();
  state.reachability.stop();
  state.disposeConnectivity?.();
  state.disposeConnectivity = null;
  state.connected = false;
  detachPush(state);
  await Promise.all([...state.mutationDrains].map((drain) => drain()));
  await state.runtime.stopAndDrain();
  await state.uploadQueue.stop();
}

async function disconnectState(state: LocalEngineState): Promise<void> {
  await stopSyncWork(state);
  state.status.patch({ connection: 'disconnected', hasSynced: false });
}

async function revokeDatabase(state: LocalEngineState): Promise<void> {
  state.disconnectGeneration += 1;
  state.disposeExternalDbChanged?.();
  state.disposeExternalDbChanged = null;
  await stopSyncWork(state);
  await state.options.db.disconnect();
  await state.options.deleteDatabase();
  state.status.reset();
}

async function clearState(
  state: LocalEngineState,
  reason: 'cache' | 'revoked' | 'replaced'
): Promise<void> {
  if (reason === 'revoked') {
    await revokeDatabase(state);
    return;
  }
  const reconnect = state.connected;
  const generation = state.disconnectGeneration;
  await disconnectState(state);
  if (reason === 'replaced' && generation !== state.disconnectGeneration)
    return;
  if (reason === 'cache') {
    try {
      await clearLocalCache(state.options.db, state.options.localSchema);
    } catch (error) {
      if (isSqliteClosedError(error)) return;
      throw error;
    }
  }
  state.runtime.reset();
  state.bus.emit([
    ...state.options.localSchema.cacheTableNames,
    'sync_engine_scope_meta',
    'sync_engine_write_rejections',
  ]);
  await reapplyPendingAfterWipe(
    mergeDeps(state),
    reason === 'cache' ? 'marked' : 'all'
  );
  if (reconnect && generation === state.disconnectGeneration)
    await connectState(state);
}

function toEngine(state: LocalEngineState): SyncEngine {
  const subscribeQuery: SyncEngine['subscribeQuery'] = (
    name,
    params,
    options
  ) =>
    state.runtime.subscribe({
      name,
      params,
      ...options,
    });
  return {
    db: state.appDb,
    watch: <T extends Record<string, unknown>>(query: Sql<T>) =>
      state.watches.watch(query),
    openQuery: (def, params) => state.observers.open(def, params),
    connect: () => connectState(state),
    disconnect: () => {
      state.disconnectGeneration += 1;
      return disconnectState(state);
    },
    clearLocalData: (args) => clearState(state, args?.reason ?? 'cache'),
    waitForFirstSync: () =>
      Promise.all(state.sessionHandles.map((h) => h.waitForFirstSync())).then(
        () => undefined
      ),
    refreshQueries: () => state.runtime.wakeAllAndDrain(),
    subscribeQuery,
    subscribeQueries: createSubscribeQueries(subscribeQuery),
    status: state.status.status,
    ...writeOutcomeReads({
      db: state.options.db,
      watch: (query) => state.watches.watch(query),
      clientId: state.options.getClientId,
      registry: state.options.mutationRegistry,
    }),
    wakeUploads: () => state.uploadQueue.wake(),
    notifyLocalMutation: (mutation, _args, capture) =>
      relayLocalMutationFanout({
        mutation,
        capture,
        push: state.options.push,
        db: state.options.db,
        env: state.options.getMutationEnv(),
        pubsub: state.pushPubSub,
        outbound: state.outboundLive,
        onError: (error) => handleError(state, error),
      }),
    registerMutationDrain: (drain) => {
      state.mutationDrains.add(drain);
      return () => {
        state.mutationDrains.delete(drain);
      };
    },
    ensurePush: () => {
      if (!state.connected) return;
      void attachPushIfConfigured(state, () => mergeDeps(state)).catch(
        (error) => handleError(state, error)
      );
    },
  };
}

export async function createLocalSyncEngine(
  options: CreateLocalSyncEngineOptions
): Promise<SyncEngine> {
  const merged: CreateLocalSyncEngineOptions = {
    ...options,
    mutationRegistry: withFrameworkMutations(options.mutationRegistry),
  };
  const needsReplay = await migrateLocalSchema(
    merged.db,
    merged.localSchema,
    merged
  );
  const bus = createTableChangeBus();
  if (needsReplay)
    await reapplyPendingAfterWipe(
      mergeDeps({ options: merged, bus }),
      'marked'
    );
  return toEngine(createState(merged, bus));
}
