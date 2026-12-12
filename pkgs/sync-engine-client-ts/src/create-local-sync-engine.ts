import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { EngineBlobRuntime } from '@pkgs/sync-engine-snapshots-client-ts/engine-blobs';
import {
  type ResolvedLocalSyncEngineOptions,
  resolveMutationRegistry,
  withFrameworkOptions,
} from './framework-options';
import {
  bindSyncConnectivity,
  createBlobServices,
  createReadServices,
  recoveryFor,
  relayCacheChanges,
  type ServiceErrorSink,
} from './local-sync-engine-services';
import { createTableChangeBus } from './table-change-bus';
import { openOperationsOf, writeOutcomeReads } from './write-outcome-reads';
import '@pkgs/sync-engine-shared-ts/tiger-invariants';
import { isSqliteClosedError } from '@pkgs/sync-engine-shared-ts/is-pubsub-closed-error';
import type { QueryObservers } from '@pkgs/sync-engine-snapshots-client-ts/query-observer';
import { attachPushIfConfigured, detachPush } from './attach-configured-push';
import { mutationCanceller } from './cancel-unaccepted-mutation';
import { LOCAL_WRITE_CAPTURE } from './create-mutation-client';
import { interruptedOnFailure } from './interrupted-on-failure';
import { seedLastSyncedAt } from './last-synced';
import { clearLocalCache, migrateLocalSchema } from './local-schema-migrate';
import type { LocalSyncStatusStore } from './local-sync-status';
import { createLocalSyncStatusStore } from './local-sync-status';
import { reapplyPendingAfterWipe } from './merge';
import {
  MutationUploadQueue,
  retainsLocalRowsOnRejection,
} from './mutation-upload-queue';
import { createOnlineOnlyRefusal } from './online-only-refusal';
import type { OutboundLiveBuffer } from './optimistic-fanout';
import {
  createOutboundLiveBuffer,
  relayLocalMutationFanout,
} from './optimistic-fanout';
import {
  bindRecoveryScopes,
  type createRecoveryObservation,
} from './recovery-observation';
import type { createSqlWatchRegistry } from './shared-watch-registry';
import { createSubscribeQueries } from './subscribe-queries';
import type { QuerySubscription } from './subscription-runtime';
import { SubscriptionRuntime } from './subscription-runtime';
import type {
  CreateLocalSyncEngineOptions,
  SyncEngine,
} from './sync-engine-port';
import { SyncApiAuthError } from './sync-http-client';
import {
  createSyncReachability,
  type SyncReachability,
} from './sync-reachability';
import { createTableChangeSqlClient } from './table-change-sql-client';

type LocalEngineState = {
  readonly options: ResolvedLocalSyncEngineOptions;
  readonly bus: ReturnType<typeof createTableChangeBus>;
  readonly appDb: SqlClient;
  readonly status: LocalSyncStatusStore;
  readonly reachability: SyncReachability;
  readonly recovery: ReturnType<typeof createRecoveryObservation>;
  readonly runtime: SubscriptionRuntime;
  readonly uploadQueue: MutationUploadQueue;
  readonly blobs: EngineBlobRuntime;
  readonly watches: ReturnType<typeof createSqlWatchRegistry>;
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
  readonly reportError: (error: unknown) => void;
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
      .catch((revokeError: unknown) => state.reportError(revokeError))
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
  options: ResolvedLocalSyncEngineOptions,
  bus: ReturnType<typeof createTableChangeBus>,
  stateRef: LocalEngineStateRef
): MutationUploadQueue {
  const queue = new MutationUploadQueue({
    db: options.db,
    bus,
    clientId: options.getClientId,
    postBatch: interruptedOnFailure(options.postMutations, {
      isOnline: () => options.lifecycle?.isOnline() ?? true,
      markInterrupted: (ids) => readState(stateRef).blobs.markInterrupted(ids),
    }),
    lifecycle: options.lifecycle,
    onAckFence: () => {
      const state = readState(stateRef);
      state.runtime.bumpGenerations();
      state.refreshTopics?.();
    },
    retainsLocalRows: async (name) => {
      const registry = await resolveMutationRegistry(options.mutationRegistry);
      return retainsLocalRowsOnRejection(registry[name]);
    },
    onRejected: () => readState(stateRef).runtime.wakeAllAndDrain(),
    onCommitted: (ids, requiresRepair) => {
      const state = readState(stateRef);
      state.reachability.answered();
      state.recovery.acknowledged(ids, requiresRepair);
      state.blobs
        .release(ids)
        .catch((error: unknown) => handleError(state, error));
    },
    onError: (error) => handleError(readState(stateRef), error),
    timers: options.timers,
    now: options.now,
    random: options.random,
    waitUntilAvailable: options.waitUntilAvailable,
  });
  bus.subscribe((tables) => {
    if (tables.has('sync_engine_mutations')) queue.wake();
  });
  return queue;
}

function createRuntime(
  options: ResolvedLocalSyncEngineOptions,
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
    queryRegistry: registry,
    lifecycle: options.lifecycle,
    timers: options.timers,
    reconcileIntervalMs: options.reconcileIntervalMs,
    getMergeDeps: () => mergeDeps(readState(stateRef)),
    onError: (error) => handleError(readState(stateRef), error),
    onSynced: reachability.synced,
    actorId: () => options.getMutationEnv().actorId,
    retention: options.retention,
  });
}

function openReachability(
  options: ResolvedLocalSyncEngineOptions,
  bus: LocalEngineState['bus'],
  stateRef: LocalEngineStateRef,
  status: LocalSyncStatusStore
): SyncReachability {
  const online = (): boolean => options.lifecycle?.isOnline() ?? true;
  const reachability = createSyncReachability({
    status,
    isOnline: online,
    now: options.now,
    timers: options.timers,
    ...createOnlineOnlyRefusal(options, bus, engineError(stateRef)),
  });
  status.patch({ online: online() });
  return reachability;
}

function startRecovery(state: LocalEngineState): void {
  if (!(state.options.lifecycle?.isForeground() ?? true)) return;
  state.recovery.start(state.runtime.listActive().map((entry) => entry.scope));
}

function wakeUploads(state: LocalEngineState): void {
  state.uploadQueue.wake();
  state.blobs.wake();
}

function createState(
  options: ResolvedLocalSyncEngineOptions,
  bus: LocalEngineState['bus']
): LocalEngineState {
  const appDb = createTableChangeSqlClient(options.db, bus);
  const status = createLocalSyncStatusStore();
  const stateRef: LocalEngineStateRef = { current: null };
  const reachability = openReachability(options, bus, stateRef, status);
  const runtime = createRuntime(options, stateRef, reachability);
  const onError: ServiceErrorSink = (error) =>
    handleError(readState(stateRef), error);
  const { watches, observers } = createReadServices(options, {
    bus,
    appDb,
    status,
    runtime,
    onError,
  });
  const sessionHandles = options.sessionQueries.map((spec) =>
    runtime.subscribe({ ...spec, settleOnNetworkError: true })
  );
  const uploadQueue = createUploadQueue(options, bus, stateRef);
  const blobs = createBlobServices(options, { bus, uploadQueue, onError });
  const disposeExternalDbChanged = relayCacheChanges(options, bus);
  const state: LocalEngineState = {
    options,
    bus,
    appDb,
    mutationDrains: new Set(),
    status,
    reachability,
    recovery: recoveryFor(options),
    runtime,
    uploadQueue,
    blobs,
    watches,
    observers,
    sessionHandles,
    outboundLive:
      options.push?.bufferOutboundLive === true
        ? createOutboundLiveBuffer()
        : null,
    connected: false,
    disconnectGeneration: 0,
    revokePromise: null,
    disposePush: null,
    refreshTopics: null,
    pushPubSub: null,
    disposeExternalDbChanged,
    disposeConnectivity: null,
    reportError: (error) => handleError(state, error),
  };
  stateRef.current = state;
  bindRecoveryScopes(state.runtime, state.recovery);
  return state;
}

async function connectState(state: LocalEngineState): Promise<void> {
  state.disposeConnectivity ??= bindSyncConnectivity(
    state.options.lifecycle,
    state.status,
    (online) => (online ? startRecovery(state) : state.recovery.cancel()),
    () => state.recovery.discard()
  );
  if (state.connected) {
    wakeUploads(state);
    state.refreshTopics?.();
    state.runtime.wakeAll();
    return;
  }
  if (
    state.status.status.getSnapshot().hasEverSynced &&
    (state.options.lifecycle?.isOnline() ?? true)
  )
    startRecovery(state);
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
    state.blobs.start();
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
  await state.blobs.stop();
}

async function disconnectState(state: LocalEngineState): Promise<void> {
  await stopSyncWork(state);
  state.status.patch({ connection: 'disconnected', hasSynced: false });
}

async function revokeDatabase(state: LocalEngineState): Promise<void> {
  state.disconnectGeneration += 1;
  state.watches.clearWarm();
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
  state.watches.clearWarm();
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

function subscribeQueryFor(
  state: LocalEngineState
): SyncEngine['subscribeQuery'] {
  return (name, params, options) =>
    state.runtime.subscribe({
      name,
      params,
      ...options,
    });
}

function registerDrainFor(
  state: LocalEngineState
): SyncEngine['registerMutationDrain'] {
  return (drain) => {
    state.mutationDrains.add(drain);
    return () => {
      state.mutationDrains.delete(drain);
    };
  };
}

function ensurePushFor(state: LocalEngineState): SyncEngine['ensurePush'] {
  return () => {
    if (!state.connected) return;
    void attachPushIfConfigured(state, () => mergeDeps(state)).catch((error) =>
      handleError(state, error)
    );
  };
}

function notifyLocalMutationFor(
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

function toEngine(state: LocalEngineState): SyncEngine {
  const subscribeQuery = subscribeQueryFor(state);
  const outcomeReads = writeOutcomeReads({
    db: state.options.db,
    watch: (query) => state.watches.watch(query),
    clientId: state.options.getClientId,
    registry: state.options.mutationRegistry,
    surfacedMutationNames: state.options.surfacedMutationNames,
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
    ...outcomeReads,
    openOperation: openOperationsOf({
      watch: (query) => state.watches.watch(query),
      mutationFeedback: outcomeReads.mutationFeedback,
      observers: state.observers,
      now: state.options.now,
      timers: state.options.timers,
    }),
    blobs: state.blobs.api,
    cancelUnacceptedMutation: mutationCanceller(state),
    wakeUploads: () => wakeUploads(state),
    notifyLocalMutation: notifyLocalMutationFor(state),
    registerMutationDrain: registerDrainFor(state),
    ensurePush: ensurePushFor(state),
  };
}

export async function createLocalSyncEngine(
  options: CreateLocalSyncEngineOptions
): Promise<SyncEngine> {
  const merged = withFrameworkOptions(options);
  const [needsReplay] = await Promise.all([
    migrateLocalSchema(merged.db, merged.localSchema, merged),
    LOCAL_WRITE_CAPTURE.load().catch(() => undefined),
  ]);
  const bus = createTableChangeBus();
  if (needsReplay)
    await reapplyPendingAfterWipe(
      mergeDeps({ options: merged, bus }),
      'marked'
    );
  return toEngine(createState(merged, bus));
}
