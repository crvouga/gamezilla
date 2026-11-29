import type { Clock } from '@pkgs/clock-shared-ts/types';

/**
 * A connection admitted moments ago that the room calls expired again is
 * not helped by asking once more: its refusal stands.
 */
export const READMISSION_MIN_INTERVAL_MS = 5_000;

/**
 * What a device does when the room refuses it because the lifetime its
 * connection was admitted for has passed: it opens the connection afresh,
 * so it is admitted again, and what it had sent goes out once more.
 */
export function createReadmission(args: {
  readonly clock: Clock;
  /** Open the connection afresh; absent when the transport cannot. */
  readonly reconnect: (() => void) | undefined;
}) {
  let asking = false;
  let askedAt = Number.NEGATIVE_INFINITY;
  return {
    /**
     * Whether the refusal is answered by asking to be admitted again. What
     * was refused then stays queued; `false` leaves the refusal standing.
     */
    ask(): boolean {
      if (args.reconnect === undefined) return false;
      // Several refusals can arrive from the connection being replaced.
      if (asking) return true;
      const now = args.clock.now();
      if (now - askedAt < READMISSION_MIN_INTERVAL_MS) return false;
      asking = true;
      askedAt = now;
      args.reconnect();
      return true;
    },
    /** The room answered the connection that was opened afresh. */
    admitted(): void {
      asking = false;
    },
  };
}
