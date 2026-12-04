import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';

const MAX_PUMP_ROUNDS = 10_000;

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 64; i += 1) await Promise.resolve();
}

export function selfAdvancingClock(): { clock: Clock; timers: Timers } {
  const harness = createHarnessClock();
  let pumping = false;
  const pump = async (): Promise<void> => {
    if (pumping) return;
    pumping = true;
    try {
      for (let round = 0; round < MAX_PUMP_ROUNDS; round += 1) {
        await flushMicrotasks();
        const due = harness.clock.nextDueAt();
        if (due === null) return;
        harness.clock.set(Math.max(due, harness.clock.now()));
      }
      throw new Error(
        `selfAdvancingClock: timers still due after ${String(MAX_PUMP_ROUNDS)} pump rounds`
      );
    } finally {
      pumping = false;
    }
  };
  return {
    clock: harness.clock,
    timers: {
      ...harness.timers,
      setTimeout: (fn, ms) => {
        const handle = harness.timers.setTimeout(fn, ms);
        void pump();
        return handle;
      },
      setInterval: () => Symbol('interval'),
      clearInterval: () => undefined,
    },
  };
}
