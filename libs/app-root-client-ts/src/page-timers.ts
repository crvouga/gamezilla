// @io-wall-ok timers

import type { Timers } from '@pkgs/clock-shared-ts/types';

type TimerHandle = ReturnType<typeof globalThis.setTimeout>;

function isTimerHandle(handle: unknown): handle is TimerHandle {
  return (
    typeof handle === 'number' ||
    (typeof handle === 'object' && handle !== null)
  );
}

export function pageTimers(): Timers {
  return {
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (handle) => {
      if (isTimerHandle(handle)) globalThis.clearTimeout(handle);
    },
    setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
    clearInterval: (handle) => {
      if (isTimerHandle(handle)) globalThis.clearInterval(handle);
    },
  };
}
