import type { Timers } from '@pkgs/clock-shared-ts/types';

export class TimerLoop {
  private handle: unknown;
  constructor(
    private readonly timers: Timers,
    private readonly run: () => Promise<void>
  ) {}
  arm(delayMs: number): void {
    this.cancel();
    this.handle = this.timers.setTimeout(() => {
      void this.run();
    }, delayMs);
  }
  cancel(): void {
    this.timers.clearTimeout(this.handle);
    this.handle = undefined;
  }
}
