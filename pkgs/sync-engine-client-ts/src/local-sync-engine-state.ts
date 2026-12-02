import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { QueryObservers } from '@pkgs/sync-engine-snapshots-client-ts/query-observer';
import type { CreateLocalSyncEngineOptions } from './local-sync-engine-options';
import type { LocalSyncStatusStore } from './local-sync-status';
import type { MutationUploadQueue } from './mutation-upload-queue';
import type { OutboundLiveBuffer } from './optimistic-fanout';
import type { createRecoveryObservation } from './recovery-observation';
import type { createSharedWatchRegistry } from './shared-watch-registry';
import type { SubscriptionRuntime } from './subscription-runtime';
import type { QuerySubscription } from './subscription-runtime-types';
import type { SyncReachability } from './sync-reachability';
import type { createTableChangeBus } from './table-change-sql-client';

export type LocalEngineState = {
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

export type LocalEngineStateRef = { current: LocalEngineState | null };

export function readState(ref: LocalEngineStateRef): LocalEngineState {
  assert.defined(ref.current, 'Local sync engine not initialized');
  return ref.current;
}

export function mergeDeps(state: Pick<LocalEngineState, 'options' | 'bus'>) {
  return {
    db: state.options.db,
    registry: state.options.mutationRegistry,
    env: state.options.getMutationEnv(),
    bus: state.bus,
    clientId: state.options.getClientId(),
  };
}
