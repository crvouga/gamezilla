import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { Random } from '@pkgs/uuid-shared-ts/create-id';

export type ReconnectScheduleOptions = {
  baseMs: number;
  maxMs: number;
  jitterMs: number;
  timers: Timers;
  random: Random;
  onDue: () => void;
};

const MAX_BACKOFF_DOUBLINGS = 10;

export class ReconnectSchedule {
  private timer: unknown = null;
  private attempt = 0;

  constructor(private readonly options: ReconnectScheduleOptions) {}

  schedule(): void {
    if (this.timer !== null) return;
    const delayMs = this.nextDelayMs();
    this.timer = this.options.timers.setTimeout(() => {
      this.timer = null;
      this.options.onDue();
    }, delayMs);
  }

  cancel(): void {
    if (this.timer === null) return;
    this.options.timers.clearTimeout(this.timer);
    this.timer = null;
  }

  reset(): void {
    this.attempt = 0;
  }

  private nextDelayMs(): number {
    const { baseMs, maxMs, jitterMs, random } = this.options;
    const attempt = this.attempt++;
    const cap = Math.min(
      maxMs,
      baseMs * 2 ** Math.min(attempt, MAX_BACKOFF_DOUBLINGS)
    );
    const jitter = jitterMs > 0 ? Math.floor(random() * jitterMs) : 0;
    return cap + jitter;
  }
}
