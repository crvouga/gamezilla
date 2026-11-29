import type { Timers } from '@pkgs/clock-shared-ts/types';

/** Probe the browser connection once while a renderer read is stalled. */
export function withSlowReadProbe(
  read: (expression: string) => Promise<boolean>,
  probe: () => Promise<unknown>,
  timers: Timers
) {
  return async (expression: string): Promise<boolean> => {
    const timer = timers.setTimeout(() => {
      // The diagnostic watcher reports rejection; it never replaces the read's verdict.
      void probe().catch(() => undefined);
    }, 5_000);
    try {
      return await read(expression);
    } finally {
      timers.clearTimeout(timer);
    }
  };
}
