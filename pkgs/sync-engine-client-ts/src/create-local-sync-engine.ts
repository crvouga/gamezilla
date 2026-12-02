import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { withFrameworkMutations } from '@pkgs/sync-engine-shared-ts/with-framework-mutations';
import type { QueryObservers } from '@pkgs/sync-engine-snapshots-client-ts/query-observer';
import { createEngineObservers } from '@pkgs/sync-engine-snapshots-client-ts/query-observer';
import { createSqlWatch } from './sql-watch';
import { createTableChangeBus } from './table-change-sql-client';
import { writeOutcomeReads } from './write-outcome-reads';
import '@pkgs/sync-engine-shared-ts/tiger-invariants';
import { attachPushIfConfigured } from './attach-configured-push';
import { migrateLocalSchema } from './local-schema-migrate';
import {
  clearState,
  connectState,
  disconnectState,
  handleError,
} from './local-sync-engine-lifecycle';
import type { CreateLocalSyncEngineOptions } from './local-sync-engine-options';
import type {
  LocalEngineState,
  LocalEngineStateRef,
} from './local-sync-engine-state';
import { mergeDeps, readState } from './local-sync-engine-state';
import type { LocalSyncStatusStore } from './local-sync-status';
import { createLocalSyncStatusStore } from './local-sync-status';
import { reapplyPendingAfterWipe } from './merge';
import { MutationUploadQueue } from './mutation-upload-queue';
import { createOnlineOnlyRefusal } from './online-only-refusal';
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
import { SubscriptionRuntime } from './subscription-runtime';
import type { SyncEngine } from './sync-engine-port';
import {
  createSyncReachability,
  type SyncReachability,
} from './sync-reachability';
import {
  createTableChangeSqlClient,
  relayExternalDbChanges,
} from './table-change-sql-client';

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

function createConnectivity(
  options: CreateLocalSyncEngineOptions,
  bus: LocalEngineState['bus'],
  stateRef: LocalEngineStateRef
): {
  readonly status: LocalSyncStatusStore;
  readonly reachability: SyncReachability;
} {
  const status = createLocalSyncStatusStore();
  const reachability = createSyncReachability({
    status,
    isOnline: () => options.lifecycle?.isOnline() ?? true,
    now: options.now,
    timers: options.timers,
    ...createOnlineOnlyRefusal(options, bus, engineError(stateRef)),
  });
  status.patch({ online: options.lifecycle?.isOnline() ?? true });
  return { status, reachability };
}

function createObservers(parts: {
  readonly options: CreateLocalSyncEngineOptions;
  readonly stateRef: LocalEngineStateRef;
  readonly runtime: SubscriptionRuntime;
  readonly watches: ReturnType<typeof createSharedWatchRegistry>;
  readonly status: LocalSyncStatusStore;
}): QueryObservers {
  const { options, stateRef, runtime, watches, status } = parts;
  return createEngineObservers({
    db: options.db,
    runtime,
    watch: (query) => watches.watch(query),
    status: status.status,
    now: options.now,
    timers: options.timers,
    actorId: () => options.getMutationEnv().actorId,
    onError: (error) => handleError(readState(stateRef), error),
  });
}

function relayExternalChanges(
  options: CreateLocalSyncEngineOptions,
  bus: LocalEngineState['bus']
): ReturnType<typeof relayExternalDbChanges> {
  return relayExternalDbChanges({
    subscribe: options.subscribeExternalDbChanged,
    bus,
    tables: [
      ...options.localSchema.cacheTableNames,
      'sync_engine_mutations',
      'sync_engine_scope_meta',
      'sync_engine_write_rejections',
    ],
  });
}

function createState(
  options: CreateLocalSyncEngineOptions,
  bus: LocalEngineState['bus']
): LocalEngineState {
  const appDb = createTableChangeSqlClient(options.db, bus);
  const stateRef: LocalEngineStateRef = { current: null };
  const { status, reachability } = createConnectivity(options, bus, stateRef);
  const runtime = createRuntime(options, stateRef, reachability);
  const watches = createWatches(options, appDb, bus);
  const observers = createObservers({
    options,
    stateRef,
    runtime,
    watches,
    status,
  });
  const sessionHandles = options.sessionQueries.map((spec) =>
    runtime.subscribe({ ...spec, settleOnNetworkError: true })
  );
  const uploadQueue = createUploadQueue(options, bus, stateRef);
  bus.subscribe((tables) => {
    if (tables.has('sync_engine_mutations')) uploadQueue.wake();
  });
  const bufferOutbound = options.push?.bufferOutboundLive === true;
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
    disposeExternalDbChanged: relayExternalChanges(options, bus),
    disposeConnectivity: null,
  };
  stateRef.current = state;
  bindRecoveryScopes(state.runtime, state.recovery);
  return state;
}

function subscribeQueryOn(
  state: LocalEngineState
): SyncEngine['subscribeQuery'] {
  return (name, params, options) =>
    state.runtime.subscribe({
      name,
      params,
      ...options,
    });
}

async function waitForSessionSync(state: LocalEngineState): Promise<void> {
  await Promise.all(state.sessionHandles.map((h) => h.waitForFirstSync()));
}

function registerMutationDrainOn(
  state: LocalEngineState
): SyncEngine['registerMutationDrain'] {
  return (drain) => {
    state.mutationDrains.add(drain);
    return () => {
      state.mutationDrains.delete(drain);
    };
  };
}

function notifyLocalMutationOn(
  state: LocalEngineState
): SyncEngine['notifyLocalMutation'] {
  return (mutation, _args, capture) =>
    relayLocalMutationFanout({
      mutation,
      capture,
      push: state.options.push,
      db: state.options.db,
      env: state.options.getMutationEnv(),
      pubsub: state.pushPubSub,
      outbound: state.outboundLive,
      onError: (error) => handleError(state, error),
    });
}

function ensurePushOn(state: LocalEngineState): SyncEngine['ensurePush'] {
  return () => {
    if (!state.connected) return;
    void attachPushIfConfigured(state, () => mergeDeps(state)).catch((error) =>
      handleError(state, error)
    );
  };
}

function toEngine(state: LocalEngineState): SyncEngine {
  const subscribeQuery = subscribeQueryOn(state);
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
    waitForFirstSync: () => waitForSessionSync(state),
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
    notifyLocalMutation: notifyLocalMutationOn(state),
    registerMutationDrain: registerMutationDrainOn(state),
    ensurePush: ensurePushOn(state),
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
