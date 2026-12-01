import type { Timers } from '@pkgs/clock-shared-ts/types';

export const HOLD_DELAY_MS = 360;
export const HOLD_INTERVAL_MS = 150;

export type HoldRepeat = {
  readonly start: () => void;
  readonly stop: () => void;
};

export function createHoldRepeat(args: {
  readonly timers: Timers;
  readonly fire: () => void;
  readonly delayMs?: number;
  readonly intervalMs?: number;
}): HoldRepeat {
  let waiting: unknown = null;
  let repeating: unknown = null;
  const stop = (): void => {
    if (waiting !== null) args.timers.clearTimeout(waiting);
    if (repeating !== null) args.timers.clearInterval(repeating);
    waiting = null;
    repeating = null;
  };
  const start = (): void => {
    stop();
    waiting = args.timers.setTimeout(() => {
      waiting = null;
      args.fire();
      repeating = args.timers.setInterval(
        args.fire,
        args.intervalMs ?? HOLD_INTERVAL_MS
      );
    }, args.delayMs ?? HOLD_DELAY_MS);
  };
  return { start, stop };
}
