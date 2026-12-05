import { present } from '@pkgs/assert-root-shared-ts/present';
import type { SeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import type { VirtualClock } from './clock';
import type { DrainContext } from './scheduler-core';
import {
  pushTask,
  runForDuration,
  runUntilPred,
  runUntilQuiescentHeap,
  sleepForDuration,
} from './scheduler-core';
import type { Task, TaskBody } from './scheduler-types';
import type { TraceRecorder } from './trace';

export type Scheduler = {
  readonly clock: VirtualClock;
  readonly scheduleAt: (at: number, run: TaskBody, label?: string) => void;
  readonly scheduleAfter: (ms: number, run: TaskBody, label?: string) => void;
  readonly pendingTaskCount: () => number;
  readonly nextDueAt: () => number | null;
  readonly reset: (atMs: number) => void;
  readonly runFor: (durationMs: number) => Promise<void>;
  readonly sleep: (durationMs: number) => Promise<void>;
  readonly starvedAdvances: () => number;
  readonly runUntilQuiescent: (opts?: {
    readonly maxSteps?: number;
    readonly maxVirtualMs?: number;
  }) => Promise<void>;
  readonly runUntil: (
    pred: () => boolean | Promise<boolean>,
    opts?: { readonly maxVirtualMs?: number; readonly maxSteps?: number }
  ) => Promise<boolean>;
};

export type SchedulerOptions = {
  readonly trace?: TraceRecorder;
  readonly choiceRng?: SeededRng;
};

function createDrainGate(): <T>(fn: () => Promise<T>) => Promise<T> {
  let draining = false;
  return async (fn) => {
    if (draining) throw new Error('Scheduler: nested drain');
    draining = true;
    try {
      return await fn();
    } finally {
      draining = false;
    }
  };
}

export function createScheduler(
  clock: VirtualClock,
  opts?: SchedulerOptions
): Scheduler {
  const heap: Task[] = [];
  let seq = 0;
  const gate = createDrainGate();
  const trace = opts?.trace;
  const choiceRng = opts?.choiceRng;
  const inFlight: DrainContext['inFlight'] = [];
  const stats: DrainContext['stats'] = { starvedAdvances: 0 };

  const makeCtx = (): DrainContext => ({
    heap,
    clock,
    inFlight,
    budget: { steps: 0 },
    stats,
    ...(choiceRng !== undefined ? { choiceRng } : {}),
    ...(trace !== undefined ? { trace } : {}),
  });

  const scheduleAt = (at: number, run: TaskBody, label = 'task'): void => {
    if (!(at >= 0) || !Number.isFinite(at)) {
      throw new Error(`Scheduler.scheduleAt: bad at ${at}`);
    }
    const taskId = seq++;
    pushTask(heap, { at, id: taskId, run, label });
    trace?.record({ type: 'task_create', taskId, at, label });
  };

  return {
    clock,
    scheduleAt,
    scheduleAfter: (ms, run, label) =>
      scheduleAt(clock.now() + Math.max(0, ms), run, label),
    pendingTaskCount: () => heap.length,
    nextDueAt: () =>
      heap.length === 0 ? null : present(heap[0], 'heap[0]').at,
    reset(atMs) {
      heap.length = 0;
      clock.reset(atMs);
    },
    starvedAdvances: () => stats.starvedAdvances,
    runFor: (durationMs) => gate(() => runForDuration(makeCtx(), durationMs)),
    sleep: (durationMs) => gate(() => sleepForDuration(makeCtx(), durationMs)),
    runUntilQuiescent: (opts) =>
      gate(() => runUntilQuiescentHeap(makeCtx(), opts)),
    runUntil: (pred, opts) =>
      gate(() =>
        runUntilPred({
          ctx: makeCtx(),
          pred,
          ...(opts !== undefined ? { opts } : {}),
        })
      ),
  };
}
