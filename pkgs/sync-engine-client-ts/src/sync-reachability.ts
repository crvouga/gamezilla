import type { Timers } from '@pkgs/clock-shared-ts/types';
import { HttpNetworkError } from '@pkgs/http-client-shared-ts/http-network-error';
import type { LocalSyncStatusStore } from './local-sync-status';
import { createReconnectOutcome } from './reconnect-outcome';
import { SyncApiAuthError } from './sync-http-client';

function isHttpNetworkError(error: unknown): boolean {
  return (
    error instanceof HttpNetworkError ||
    (error instanceof Error && error.name === 'HttpNetworkError')
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Whether the server can be reached, as sync requests show it. Being offline
 * means the device cannot reach everyone else, so online-only actions are
 * refused. A failed request is not by itself that: a server that answered
 * with an error is reachable, and a request that never reached it on a
 * confirmed connection is a hiccup the app retries on its own. The device is
 * offline when a request cannot reach the server before the connection is
 * confirmed, or again after that retry; then `lost` settles what was taken
 * during the hiccup as taken offline.
 */
export type SyncReachability = {
  /** A sweep answered every scope: the connection is confirmed. */
  readonly synced: () => void;
  /** The server accepted an upload: it is reachable. */
  readonly answered: () => void;
  /** A sync request failed (not an expired or revoked session). */
  readonly failed: (error: unknown) => void;
  /** The engine stopped syncing. */
  readonly stop: () => void;
};

export function createSyncReachability(args: {
  readonly status: LocalSyncStatusStore;
  readonly isOnline: () => boolean;
  readonly now: () => number;
  /** Absent: a lost connection's outcome is not measured. */
  readonly timers?: Pick<Timers, 'setTimeout' | 'clearTimeout'>;
  /**
   * The trouble began: the first request since the server last answered
   * that did not reach it. What is taken from then on is taken while the
   * connection is already failing.
   */
  readonly troubleBegan: () => void;
  /** A request could not reach the server: the connection is lost. */
  readonly lost: () => void;
}): SyncReachability {
  let unanswered = 0;
  const reconnect =
    args.timers === undefined
      ? null
      : createReconnectOutcome({
          timers: args.timers,
          isOnline: args.isOnline,
        });
  const unreachable = (error: unknown): boolean => {
    if (!isHttpNetworkError(error)) return false;
    if (unanswered === 0) args.troubleBegan();
    unanswered += 1;
    return !args.status.status.getSnapshot().hasSynced || unanswered > 1;
  };
  return {
    synced: () => {
      unanswered = 0;
      reconnect?.inStep();
      args.status.patch({
        connection: 'connected',
        online: args.isOnline(),
        hasSynced: true,
        lastSyncedAtMs: args.now(),
        lastError: null,
        upgradeRequired: false,
      });
    },
    answered: () => {
      unanswered = 0;
    },
    failed: (error) => {
      // Protocol cut: the app is outdated. Kept until a sync succeeds again.
      const upgradeRequired =
        error instanceof SyncApiAuthError &&
        error.reason === 'upgrade_required';
      const lost = unreachable(error);
      args.status.patch({
        lastError: errorMessage(error),
        ...(upgradeRequired || lost ? { online: false } : {}),
        ...(upgradeRequired ? { upgradeRequired: true } : {}),
      });
      if (lost) {
        reconnect?.lost();
        args.lost();
      }
    },
    stop: () => reconnect?.stop(),
  };
}
