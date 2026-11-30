// @io-wall-ok
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';

export const wallWait = {
  now: () => wallClock.now(),
  sleep: (ms: number) =>
    new Promise<void>((resolve) => {
      wallTimers.setTimeout(() => resolve(), ms);
    }),
} as const;
