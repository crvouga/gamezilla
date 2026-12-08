import type {
  NetworkState,
  NetworkStatePort,
} from '@pkgs/device-shared-ts/network-state';
import { createWebAppLifecycle } from '@pkgs/device-shared-ts/web-app-lifecycle';
import type {
  AppLifecycle,
  AppLifecycleEvent,
} from '@pkgs/sync-engine-shared-ts/app-lifecycle';

function alwaysForegroundLifecycle(): AppLifecycle {
  return {
    isForeground: () => true,
    isOnline: () => true,
    subscribe: () => () => undefined,
  };
}

function browserLifecycle(): AppLifecycle {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return alwaysForegroundLifecycle();
  }
  return createWebAppLifecycle({ document, window });
}

function reachable(state: NetworkState): boolean {
  return state.isConnected !== false && state.isInternetReachable !== false;
}

export type DisposableAppLifecycle = AppLifecycle & {
  readonly dispose: () => void;
};

export function withNetworkState(
  lifecycle: AppLifecycle,
  network: NetworkStatePort
): DisposableAppLifecycle {
  const listeners = new Set<(event: AppLifecycleEvent) => void>();
  const emit = (event: AppLifecycleEvent): void => {
    for (const listener of [...listeners]) listener(event);
  };
  let networkOnline = true;
  const isOnline = (): boolean => lifecycle.isOnline() && networkOnline;
  let online = isOnline();
  const report = (): void => {
    const next = isOnline();
    if (next === online) return;
    online = next;
    emit(next ? 'online' : 'offline');
  };
  const stopLifecycle = lifecycle.subscribe((event) => {
    if (event === 'online' || event === 'offline') report();
    else emit(event);
  });
  const stopNetwork = network.subscribe((state) => {
    networkOnline = reachable(state);
    report();
  });
  return {
    isForeground: lifecycle.isForeground,
    isOnline: () => {
      report();
      return online;
    },
    subscribe: (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    dispose: () => {
      stopLifecycle();
      stopNetwork();
      listeners.clear();
    },
  };
}

export function createAppSyncLifecycle(
  network: NetworkStatePort,
  lifecycle?: AppLifecycle
): DisposableAppLifecycle {
  return withNetworkState(lifecycle ?? browserLifecycle(), network);
}
