import type { Timers } from '@pkgs/clock-shared-ts/types';
import { recordExperience } from '@pkgs/observability-root-shared-ts/experience-metrics';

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
