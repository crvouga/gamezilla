// @io-wall-ok timers
import {
  clearInterval as nodeClearInterval,
  clearTimeout as nodeClearTimeout,
  setInterval as nodeSetInterval,
  setTimeout as nodeSetTimeout,
} from 'node:timers';
import type { Timers } from '@pkgs/clock-shared-ts/types';

function isNodeTimerHandle(handle: unknown): handle is NodeJS.Timeout {
  return typeof handle === 'object' && handle !== null && 'refresh' in handle;
}

export const harnessNodeTimers: Timers = {
  setTimeout: (fn, ms) => nodeSetTimeout(fn, ms),
  clearTimeout: (handle) => {
    if (isNodeTimerHandle(handle)) nodeClearTimeout(handle);
  },
  setInterval: (fn, ms) => nodeSetInterval(fn, ms),
  clearInterval: (handle) => {
    if (isNodeTimerHandle(handle)) nodeClearInterval(handle);
  },
};
