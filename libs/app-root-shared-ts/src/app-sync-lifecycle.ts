/**
 * Browser foreground / online signals → sync-engine `AppLifecycle` port.
 * Created once per engine; listeners stay for the document lifetime.
 * Falls back to an always-foreground, always-online port when no DOM exists
 * (test hosts without `document`).
 */

import type {
  NetworkState,
  NetworkStatePort,
} from '@pkgs/device-shared-ts/network-state';
import { createWebAppLifecycle } from '@pkgs/device-shared-ts/web-app-lifecycle';
import type {
  AppLifecycle,
  AppLifecycleEvent,
} from '@pkgs/sync-engine-shared-ts/app-lifecycle';

type BrowserGlobals = {
  document?: {
    visibilityState: string;
    addEventListener(type: string, listener: () => void): void;
  };
  window?: {
    navigator?: { onLine?: boolean };
    addEventListener(type: string, listener: () => void): void;
  };
};

function alwaysForegroundLifecycle(): AppLifecycle {
  return {
    isForeground: () => true,
    isOnline: () => true,
    subscribe: () => () => undefined,
  };
}

function browserLifecycle(): AppLifecycle {
  const globals = globalThis as unknown as BrowserGlobals;
  const doc = globals.document;
  const win = globals.window;
  if (doc === undefined || win === undefined) {
    return alwaysForegroundLifecycle();
  }
  return createWebAppLifecycle({
    document: doc,
    window: {
      navigator: win.navigator,
      addEventListener: win.addEventListener.bind(win),
    },
  });
}

function reachable(state: NetworkState): boolean {
  return state.isConnected !== false && state.isInternetReachable !== false;
}

/**
 * `lifecycle`, offline also while the device's network state says so, such
 * as when the person chose Work offline: the engine, and every online-only
 * action, know at once that the device is offline, as its screens do.
 */
// regression: work-offline-online-only-action-refused-locally
export function withNetworkState(
  lifecycle: AppLifecycle,
  network: NetworkStatePort
): AppLifecycle {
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
  lifecycle.subscribe((event) => {
    if (event === 'online' || event === 'offline') report();
    else emit(event);
  });
  network.subscribe((state) => {
    networkOnline = reachable(state);
    report();
  });
  return {
    isForeground: lifecycle.isForeground,
    isOnline: () => online,
    subscribe: (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
}

/** The engine's lifecycle: the browser's, and the device's network state. */
export function createAppSyncLifecycle(
  network: NetworkStatePort
): AppLifecycle {
  return withNetworkState(browserLifecycle(), network);
}
