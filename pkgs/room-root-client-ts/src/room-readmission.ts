import type { Clock } from '@pkgs/clock-shared-ts/types';

export const READMISSION_MIN_INTERVAL_MS = 5_000;

export function createReadmission(args: {
  readonly clock: Clock;
  readonly reconnect: (() => void) | undefined;
}) {
  let asking = false;
  let askedAt = Number.NEGATIVE_INFINITY;
  return {
    ask(): boolean {
      if (args.reconnect === undefined) return false;
      if (asking) return true;
      const now = args.clock.now();
      if (now - askedAt < READMISSION_MIN_INTERVAL_MS) return false;
      asking = true;
      askedAt = now;
      args.reconnect();
      return true;
    },
    admitted(): void {
      asking = false;
    },
  };
}
