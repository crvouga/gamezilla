// @io-wall-ok clock timers
import type { Clock, Timers } from './types';

export const wallClock: Clock = {
  now: () => Date.now(),
};

export const monotonicClock: Clock = {
  now: () => performance.now(),
};

export const wallTimers: Timers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => {
    globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>);
  },
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (handle) => {
    globalThis.clearInterval(
      handle as ReturnType<typeof globalThis.setInterval>
    );
  },
};
