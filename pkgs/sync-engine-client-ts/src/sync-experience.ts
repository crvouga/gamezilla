/**
 * How the sync engine's own work feels on a person's device: how long a
 * change that had to wait takes to reach the app once it can be sent, and
 * whether a lost connection comes back in step (`specs/runtime/changes-reach-everyone.openslo.yaml`).
 */

import type { Timers } from '@pkgs/clock-shared-ts/types';
import { recordExperience } from '@pkgs/observability-root-shared-ts/experience-metrics';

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
      if (timer !== undefined || !args.isOnline()) return;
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
