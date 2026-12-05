import type { NetworkState } from '@pkgs/device-shared-ts/network-state';
import type { StatusDotStatus } from '@pkgs/ui-root-client-ts/status-dot';
import { type Accessor, createSignal, onCleanup } from 'solid-js';

import { useNetworkStatePort } from './device-ports-context';
import { useOfflinePreference } from './offline-preference';
import { resolveConnectivityStatus } from './resolve-connectivity-status';
import { useSyncStatus } from './sync-status-context';

function isOnline(state: NetworkState): boolean {
  return state.isConnected !== false && state.isInternetReachable !== false;
}

export function createNetworkOnline(): Accessor<boolean> {
  const network = useNetworkStatePort();
  let seed = true;
  let report = (next: boolean): void => {
    seed = next;
  };
  onCleanup(network.subscribe((state) => report(isOnline(state))));
  const [online, setOnline] = createSignal(seed);
  report = setOnline;
  return online;
}

export type Connectivity = {
  readonly online: Accessor<boolean>;
  readonly status: Accessor<StatusDotStatus>;
  readonly syncError: Accessor<boolean>;
};

export function createConnectivity(): Connectivity {
  const online = createNetworkOnline();
  const { offline: workingOffline } = useOfflinePreference();
  const syncStatus = useSyncStatus();
  const syncError = (): boolean => {
    const error = syncStatus().lastError;
    return error !== null && error.length > 0;
  };
  const status = (): StatusDotStatus => {
    const sync = syncStatus();
    return resolveConnectivityStatus({
      browserOnline: online(),
      workingOffline: workingOffline(),
      syncOnline: sync.online,
      syncError: syncError(),
      connection: sync.connection,
      hasSynced: sync.hasSynced,
    });
  };
  return { online, status, syncError };
}
