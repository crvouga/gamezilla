// @io-wall-ok clock timers
import type { Clock, Timers } from './types';

type WallTimerHandle = ReturnType<typeof globalThis.setTimeout>;

export const wallClock: Clock = {
  now: () => Date.now(),
};

export const monotonicClock: Clock = {
  now: () => performance.now(),
};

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
