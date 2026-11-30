import type { Timers } from '@pkgs/clock-shared-ts/types';
import { HttpNetworkError } from '@pkgs/http-client-shared-ts/http-network-error';
import {
  experienceEnabled,
  recordExperience,
} from '@pkgs/observability-root-shared-ts/experience-metrics';
import type { LocalSyncStatusStore } from './local-sync-status';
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

/*
 * How the sync engine's own work feels on a person's device: how long a
 * change that had to wait takes to reach the app once it can be sent, and
 * whether a lost connection comes back in step
 * (`specs/runtime/changes-reach-everyone.openslo.yaml`).
 */

/**
 * Changes that had to wait (made offline, while the app was out of reach, or
 * left unsent by an earlier visit), timed from the moment the device could
 * send them, or from their making if that was later, until the app has them.
 * Once the queue has emptied, new changes go straight out and are not timed
 * here.
 */
export function createPendingChangeTiming(now: () => number) {
  let sendableAt: number | null = null;
  const waiting = new Map<string, number>();
  return {
    /** The device cannot send: offline, or the app out of reach. */
    blocked(): void {
      sendableAt = null;
      waiting.clear();
    },
    /** The device can send again: whatever is queued has waited. */
    sendable(): void {
      sendableAt = now();
    },
    /** These queued changes are about to be sent. */
    sending(
      rows: readonly { readonly id: string; readonly created_at: string }[]
    ): void {
      if (sendableAt === null) return;
      for (const row of rows) {
        if (waiting.has(row.id)) continue;
        const made = Date.parse(row.created_at);
        waiting.set(
          row.id,
          Number.isFinite(made) ? Math.max(sendableAt, made) : sendableAt
        );
      }
    },
    /** The app confirmed (applied or refused) these changes. */
    acknowledged(ids: readonly string[]): void {
      const at = now();
      for (const id of ids) {
        const from = waiting.get(id);
        if (from === undefined) continue;
        waiting.delete(id);
        recordExperience('pending-change', Math.max(0, at - from));
      }
    },
    /** Nothing is queued: the backlog has gone. */
    drained(): void {
      sendableAt = null;
      waiting.clear();
    },
  };
}

/**
 * How long a device that lost the app while online keeps trying before the
 * loss counts as not found again. The app itself never stops retrying; past
 * this a person has long concluded it is broken.
 */
export const RECONNECT_GIVE_UP_MS = 60_000;

/**
 * One outcome per connection lost while the device is online: found again
 * and back in step, or not within {@link RECONNECT_GIVE_UP_MS}. A loss that
 * ends with the device offline, or with the engine stopping, is not counted.
 * Without an installed recorder nothing is measured, so no timer is armed.
 */
export function createReconnectOutcome(args: {
  readonly timers: Pick<Timers, 'setTimeout' | 'clearTimeout'>;
  readonly isOnline: () => boolean;
}) {
  let timer: unknown;
  const settle = (outcome: boolean | null): void => {
    if (timer === undefined) return;
    args.timers.clearTimeout(timer);
    timer = undefined;
    if (outcome !== null) recordExperience('reconnect-outcome', outcome);
  };
  return {
    /** A request could not reach the app. */
    lost(): void {
      if (timer !== undefined || !args.isOnline() || !experienceEnabled())
        return;
      timer = args.timers.setTimeout(() => {
        timer = undefined;
        if (args.isOnline()) recordExperience('reconnect-outcome', false);
      }, RECONNECT_GIVE_UP_MS);
    },
    /** Every scope answered: the device is back in step. */
    inStep(): void {
      settle(true);
    },
    /** The engine stopped; nobody is waiting any longer. */
    stop(): void {
      settle(null);
    },
  };
}
