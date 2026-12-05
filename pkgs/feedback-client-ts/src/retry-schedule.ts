import type { Timers } from '@pkgs/clock-shared-ts/types';

export class RetrySchedule {
  private pending: unknown = null;

  constructor(
    private readonly timers: Timers,
    private readonly run: () => void
  ) {}

  arm(delayMs: number): void {
    if (this.pending !== null) return;
    this.pending = this.timers.setTimeout(() => {
      this.pending = null;
      this.run();
    }, delayMs);
  }

  cancel(): void {
    this.timers.clearTimeout(this.pending);
    this.pending = null;
  }
}
