// @io-wall-ok clock timers
import type { Clock, Timers } from './types';

type WallTimerHandle = ReturnType<typeof globalThis.setTimeout>;

export const wallClock: Clock = {
  now: () => Date.now(),
};

export const monotonicClock: Clock = {
  now: () => performance.now(),
};

// Handles come back from the platform timer functions, which return a number
// in browsers and a timer object in Bun and Node. Anything else is not a
// handle this adapter issued, so it is ignored, as the platform ignores it.
function isWallTimerHandle(handle: unknown): handle is WallTimerHandle {
  return (
    typeof handle === 'number' ||
    (typeof handle === 'object' && handle !== null)
  );
}

export const wallTimers: Timers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => {
    if (isWallTimerHandle(handle)) globalThis.clearTimeout(handle);
  },
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (handle) => {
    if (isWallTimerHandle(handle)) globalThis.clearInterval(handle);
  },
};
