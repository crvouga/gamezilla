// @io-wall-ok clock timers
import type { VirtualClock } from './clock';
import type { Scheduler as VirtualScheduler } from './scheduler';
import type { Scheduler } from './scheduler-api';
import type { TaskBody } from './scheduler-types';

function cannotSleep(): Promise<void> {
  return Promise.reject(
    new Error('a wall-clock scheduler cannot sleep through time')
  );
}

function realTimeClock(): VirtualClock {
  return {
    now: () => Date.now(),
    advance() {
      throw new Error('a wall clock cannot jump ahead');
    },
    set() {
      throw new Error('a wall clock cannot be reassigned');
    },
    reset() {
      throw new Error('a wall clock cannot be reset');
    },
  };
}

function sleepMs(ms: number): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function createWallUnderlying(
  clock: VirtualClock,
  timers: Set<ReturnType<typeof setTimeout>>,
  settleMs: number
): VirtualScheduler {
  const underlying: VirtualScheduler = {
    clock,
    scheduleAt(at: number, run: TaskBody) {
      const delay = Math.max(0, at - Date.now());
      const t = setTimeout(() => {
        timers.delete(t);
        void run();
      }, delay);
      timers.add(t);
    },
    scheduleAfter(ms: number, run: TaskBody) {
      const t = setTimeout(
        () => {
          timers.delete(t);
          void run();
        },
        Math.max(0, ms)
      );
      timers.add(t);
    },
    pendingTaskCount: () => timers.size,
    nextDueAt: () => null,
    reset() {
      for (const t of timers) clearTimeout(t);
      timers.clear();
    },
    runFor: sleepMs,
    async runUntilQuiescent() {
      await sleepMs(settleMs);
    },
    async runUntil() {
      await sleepMs(settleMs);
      return true;
    },
    sleep: cannotSleep,
    starvedAdvances: () => 0,
  };
  return underlying;
}

export function createWallScheduler(opts?: {
  readonly settleMs?: number;
}): Scheduler {
  const settleMs = opts?.settleMs ?? 0;
  const clock = realTimeClock();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const underlying = createWallUnderlying(clock, timers, settleMs);

  return {
    virtual: false,
    clock,
    underlying,
    starvedAdvances: () => 0,
    schedule(task, atMs) {
      const delay = atMs === undefined ? 0 : Math.max(0, atMs - Date.now());
      const t = setTimeout(() => void task(), delay);
      timers.add(t);
      return {
        dispose() {
          clearTimeout(t);
          timers.delete(t);
        },
      };
    },
    advance: sleepMs,
    async waitForIdle() {
      await sleepMs(settleMs);
    },
  };
}
