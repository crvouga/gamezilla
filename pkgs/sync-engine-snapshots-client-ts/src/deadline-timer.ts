import type { Timers } from '@pkgs/clock-shared-ts/types';

/**
 * Owns the single pending deadline of one observed query. The owner supplies
 * the fire callback once, so re-arming is a call on this object and never a
 * direct self-call from the observer.
 */
export class DeadlineTimer {
  private handle: unknown = null;

  constructor(
    private readonly timers: Timers,
    private readonly onFire: () => void
  ) {}

  arm(delayMs: number): void {
    this.cancel();
    this.handle = this.timers.setTimeout(this.onFire, delayMs);
  }

  cancel(): void {
    if (this.handle !== null) this.timers.clearTimeout(this.handle);
    this.handle = null;
  }

  /** Called once the deadline has fired, so the handle is no longer live. */
  spent(): void {
    this.handle = null;
  }
}
