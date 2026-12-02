import type { AppLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import { isSqliteClosedError } from '@pkgs/sync-engine-shared-ts/is-pubsub-closed-error';
import { attachPushIfConfigured, detachPush } from './attach-configured-push';
import { seedLastSyncedAt } from './last-synced';
import { clearLocalCache } from './local-schema-migrate';
import type { LocalEngineState } from './local-sync-engine-state';
import { mergeDeps } from './local-sync-engine-state';
import type { LocalSyncStatusStore } from './local-sync-status';
import { reapplyPendingAfterWipe } from './merge';
import { SyncApiAuthError } from './sync-http-client';

function reportFailure(state: LocalEngineState, error: unknown): void {
  if (error instanceof SyncApiAuthError && error.reason === 'expired') {
    return;
  }
  state.reachability.failed(error);
}

function startRevoke(state: LocalEngineState): void {
  state.revokePromise ??= revokeDatabase(state)
    .catch((error: unknown) => {
      if (!state.options.isAuthRevoked(error)) reportFailure(state, error);
    })
    .finally(() => {
      state.revokePromise = null;
    });
  void state.revokePromise;
}

export function handleError(state: LocalEngineState, error: unknown): void {
  if (state.options.isAuthRevoked(error)) {
    startRevoke(state);
    return;
  }
  reportFailure(state, error);
}

export async function connectState(state: LocalEngineState): Promise<void> {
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

export async function disconnectState(state: LocalEngineState): Promise<void> {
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

export async function clearState(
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

function bindSyncConnectivity(
  lifecycle: AppLifecycle | undefined,
  status: LocalSyncStatusStore,
  observe?: (online: boolean) => void
): () => void {
  status.patch({ online: lifecycle?.isOnline() ?? true });
  return (
    lifecycle?.subscribe((event) => {
      if (event === 'online' || event === 'offline') {
        observe?.(event === 'online');
        status.patch({ online: event === 'online' });
      }
    }) ?? (() => undefined)
  );
}
