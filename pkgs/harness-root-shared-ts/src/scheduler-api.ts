import type { SeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import type { VirtualClock } from './clock';
import type { Scheduler as VirtualScheduler } from './scheduler';
import { createScheduler as createVirtualSchedulerInner } from './scheduler';
import type { TraceRecorder } from './trace';

export type TaskBody = () => void | Promise<void>;

export type Scheduler = {
  readonly virtual: boolean;
  readonly schedule: (task: TaskBody, atMs?: number) => { dispose(): void };
  readonly advance: (ms: number) => Promise<void>;
  readonly waitForIdle: () => Promise<void>;
  readonly starvedAdvances: () => number;
  readonly underlying: VirtualScheduler;
  readonly clock: VirtualClock;
};

export type CreateVirtualSchedulerOpts = {
  readonly clock: VirtualClock;
  readonly choiceRng?: SeededRng;
  readonly trace?: TraceRecorder;
};

export function createVirtualScheduler(
  opts: CreateVirtualSchedulerOpts
): Scheduler {
  const underlying = createVirtualSchedulerInner(opts.clock, {
    ...(opts.choiceRng !== undefined ? { choiceRng: opts.choiceRng } : {}),
    ...(opts.trace !== undefined ? { trace: opts.trace } : {}),
  });
  const cancelled = new WeakSet<object>();

  return {
    virtual: true,
    clock: opts.clock,
    underlying,
    starvedAdvances: () => underlying.starvedAdvances(),
    schedule(task, atMs) {
      const handle = { disposed: false };
      const run = () => {
        if (handle.disposed || cancelled.has(handle)) return;
        return task();
      };
      if (atMs === undefined) {
        underlying.scheduleAfter(0, run);
      } else {
        underlying.scheduleAt(atMs, run);
      }
      return {
        dispose() {
          handle.disposed = true;
          cancelled.add(handle);
        },
      };
    },
    async advance(ms) {
      await underlying.runFor(ms);
    },
    async waitForIdle() {
      await underlying.runFor(0);
    },
  };
}
