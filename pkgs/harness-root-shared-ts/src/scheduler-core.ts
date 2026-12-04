import { present } from '@pkgs/assert-root-shared-ts/present';
import type { SeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import type { VirtualClock } from './clock';
import { waitQuiescence } from './idle';
import type { DrainBudget } from './scheduler-limits';
import {
  advanceToNextDue,
  assertDrainBudget,
  assertQuiescentBudget,
  withinRunUntilBudget,
} from './scheduler-limits';
import type { InFlightTask, Task } from './scheduler-types';
import { choose } from './step';
import type { TraceRecorder } from './trace';

export type DrainContext = {
  readonly heap: Task[];
  readonly clock: VirtualClock;
  readonly choiceRng?: SeededRng;
  readonly trace?: TraceRecorder;
  readonly inFlight: InFlightTask[];
  readonly budget: DrainBudget;
  readonly stats: DrainStats;
};

export type DrainStats = { starvedAdvances: number };

export function pushTask(heap: Task[], item: Task): void {
  heap.push(item);
  heap.sort((a, b) => a.at - b.at || a.id - b.id);
}

function dueAt(heap: Task[], now: number): Task[] {
  if (heap.length === 0 || present(heap[0], 'heap[0]').at > now) return [];
  const at = present(heap[0], 'heap[0]').at;
  const out: Task[] = [];
  for (const q of heap) {
    if (q.at !== at) break;
    out.push(q);
  }
  return out;
}

function takeDue(heap: Task[], picked: Task): void {
  const idx = heap.indexOf(picked);
  if (idx >= 0) heap.splice(idx, 1);
}

function startTask(ctx: DrainContext, item: Task): InFlightTask {
  ctx.trace?.record({
    type: 'task_fire',
    taskId: item.id,
    at: ctx.clock.now(),
  });
  const tracked: InFlightTask = {
    taskId: item.id,
    label: item.label,
    settled: false,
    error: undefined,
    promise: Promise.resolve()
      .then(() => item.run())
      .then(
        () => {
          tracked.settled = true;
        },
        (err: unknown) => {
          tracked.settled = true;
          tracked.error = err;
        }
      ),
  };
  ctx.inFlight.push(tracked);
  return tracked;
}

function pruneInFlight(ctx: DrainContext): void {
  for (let i = ctx.inFlight.length - 1; i >= 0; i -= 1) {
    if (present(ctx.inFlight[i], 'ctx.inFlight[i]').settled)
      ctx.inFlight.splice(i, 1);
  }
}

function firstInFlightError(ctx: DrainContext): unknown {
  for (const t of ctx.inFlight) {
    if (t.settled && t.error !== undefined) return t.error;
  }
  return undefined;
}

function deadlockMessage(ctx: DrainContext): string {
  const names = ctx.inFlight
    .filter((t) => !t.settled)
    .map((t) => `${t.label}#${t.taskId}`)
    .join(', ');
  return (
    `Scheduler: deadlock — task(s) awaiting promise not managed by the ` +
    `simulation: ${names || '(unknown)'}`
  );
}

export async function fireOneDue(ctx: DrainContext): Promise<boolean> {
  const now = ctx.clock.now();
  const due = dueAt(ctx.heap, now);
  if (due.length === 0) return false;

  ctx.budget.steps += 1;
  assertDrainBudget(ctx.budget, ctx.heap);

  const picked =
    ctx.choiceRng !== undefined
      ? choose(ctx.choiceRng, 'scheduler/next', due, ctx.trace)
      : present(due[0], 'due[0]');
  takeDue(ctx.heap, picked);
  const tracked = startTask(ctx, picked);

  await Promise.race([tracked.promise, waitQuiescence()]);

  const err = firstInFlightError(ctx);
  if (err !== undefined) throw err;
  pruneInFlight(ctx);
  return true;
}

const BURST_LIMIT = 10_000;
const MAX_WALL_SPINS_BEFORE_ADVANCE = 512;
const MAX_LOOP_ROUNDS = 10_000_000;
const QUIESCENT_ROUNDS_REQUIRED = 3;

export async function fireDueTasks(ctx: DrainContext): Promise<number> {
  for (let steps = 0; steps < BURST_LIMIT; steps++) {
    const fired = await fireOneDue(ctx);
    if (!fired) return steps;
  }
  return BURST_LIMIT;
}

function roundsExhausted(operation: string): Error {
  return new Error(
    `Scheduler.${operation}: did not settle within ${String(MAX_LOOP_ROUNDS)} rounds`
  );
}

function throwIfInFlightError(ctx: DrainContext): void {
  const err = firstInFlightError(ctx);
  if (err !== undefined) throw err;
}

function inFlightPending(ctx: DrainContext): boolean {
  return ctx.inFlight.some((t) => !t.settled);
}

async function drainInFlightWallWork(ctx: DrainContext): Promise<boolean> {
  let spins = 0;
  for (let round = 0; round < MAX_LOOP_ROUNDS; round++) {
    pruneInFlight(ctx);
    throwIfInFlightError(ctx);
    if (!inFlightPending(ctx)) return true;

    const due = dueAt(ctx.heap, ctx.clock.now());
    if (due.length > 0) {
      await fireOneDue(ctx);
      spins = 0;
      continue;
    }

    if (spins >= MAX_WALL_SPINS_BEFORE_ADVANCE) return false;
    await waitQuiescence();
    spins += 1;
  }
  throw roundsExhausted('drainInFlightWallWork');
}

async function settleOrDeadlock(
  ctx: DrainContext,
  end?: number
): Promise<void> {
  for (let round = 0; round < MAX_LOOP_ROUNDS; round++) {
    const settled = await drainInFlightWallWork(ctx);
    if (settled) return;

    if (ctx.heap.length === 0) {
      throw new Error(deadlockMessage(ctx));
    }
    const nextAt = present(ctx.heap[0], 'ctx.heap[0]').at;
    if (end !== undefined && nextAt > end) {
      throw new Error(deadlockMessage(ctx));
    }
    ctx.stats.starvedAdvances += 1;
    ctx.clock.set(nextAt);
    await fireOneDue(ctx);
  }
  throw roundsExhausted('settleOrDeadlock');
}

export async function runForDuration(
  ctx: DrainContext,
  durationMs: number
): Promise<void> {
  const end = ctx.clock.now() + Math.max(0, durationMs);
  for (let round = 0; round < MAX_LOOP_ROUNDS; round++) {
    await fireDueTasks(ctx);
    if (inFlightPending(ctx)) {
      await settleOrDeadlock(ctx, end);
    }
    if (ctx.heap.length === 0 || present(ctx.heap[0], 'ctx.heap[0]').at > end) {
      ctx.clock.set(end);
      return;
    }
    advanceToNextDue(ctx.heap, ctx.clock);
  }
  throw roundsExhausted('runForDuration');
}

export async function sleepForDuration(
  ctx: DrainContext,
  durationMs: number
): Promise<void> {
  await runForDuration(ctx, 0);
  ctx.clock.set(ctx.clock.now() + Math.max(0, durationMs));
  await runForDuration(ctx, 0);
}

type QuiescenceState = { steps: number; quiescentRounds: number };

async function idleQuiescenceRound(
  ctx: DrainContext,
  state: QuiescenceState
): Promise<void> {
  if (inFlightPending(ctx)) {
    await settleOrDeadlock(ctx);
    state.quiescentRounds = 0;
    return;
  }
  await waitQuiescence();
  pruneInFlight(ctx);
  state.quiescentRounds =
    ctx.heap.length === 0 && ctx.inFlight.length === 0
      ? state.quiescentRounds + 1
      : 0;
}

async function quiescenceRound(
  ctx: DrainContext,
  state: QuiescenceState
): Promise<void> {
  pruneInFlight(ctx);
  if (ctx.heap.length === 0) {
    await idleQuiescenceRound(ctx, state);
    return;
  }
  state.quiescentRounds = 0;
  state.steps += await fireDueTasks(ctx);
  if (inFlightPending(ctx)) {
    await settleOrDeadlock(ctx);
    return;
  }
  advanceToNextDue(ctx.heap, ctx.clock);
}

export async function runUntilQuiescentHeap(
  ctx: DrainContext,
  opts?: { readonly maxSteps?: number; readonly maxVirtualMs?: number }
): Promise<void> {
  const maxSteps = opts?.maxSteps ?? 100_000;
  const maxVirtualMs = opts?.maxVirtualMs ?? 86_400_000;
  const start = ctx.clock.now();
  const state: QuiescenceState = { steps: 0, quiescentRounds: 0 };
  for (
    let round = 0;
    round < MAX_LOOP_ROUNDS &&
    state.quiescentRounds < QUIESCENT_ROUNDS_REQUIRED;
    round++
  ) {
    assertQuiescentBudget({
      steps: state.steps,
      maxSteps,
      clock: ctx.clock,
      start,
      maxVirtualMs,
    });
    await quiescenceRound(ctx, state);
  }
  if (state.quiescentRounds < QUIESCENT_ROUNDS_REQUIRED) {
    throw roundsExhausted('runUntilQuiescent');
  }
}

type PredBudget = {
  readonly ctx: DrainContext;
  readonly pred: () => boolean | Promise<boolean>;
  readonly maxSteps: number;
  readonly maxVirtualMs: number;
  readonly start: number;
  steps: number;
};

async function predRound(budget: PredBudget): Promise<boolean | undefined> {
  const { ctx, pred } = budget;
  const withinBudget = withinRunUntilBudget({
    steps: budget.steps,
    maxSteps: budget.maxSteps,
    clock: ctx.clock,
    start: budget.start,
    maxVirtualMs: budget.maxVirtualMs,
  });
  if (!withinBudget) return false;
  budget.steps += await fireDueTasks(ctx);
  if (await pred()) return true;
  if (inFlightPending(ctx)) {
    await settleOrDeadlock(ctx);
    if (await pred()) return true;
    return undefined;
  }
  if (ctx.heap.length === 0) return await pred();
  advanceToNextDue(ctx.heap, ctx.clock);
  return undefined;
}

export async function runUntilPred(args: {
  readonly ctx: DrainContext;
  readonly pred: () => boolean | Promise<boolean>;
  readonly opts?: {
    readonly maxVirtualMs?: number;
    readonly maxSteps?: number;
  };
}): Promise<boolean> {
  const { ctx, pred, opts } = args;
  if (await pred()) return true;
  const budget: PredBudget = {
    ctx,
    pred,
    maxSteps: opts?.maxSteps ?? 100_000,
    maxVirtualMs: opts?.maxVirtualMs ?? 86_400_000,
    start: ctx.clock.now(),
    steps: 0,
  };
  for (let round = 0; round < MAX_LOOP_ROUNDS; round++) {
    if (!(ctx.heap.length > 0 || inFlightPending(ctx))) return await pred();
    const outcome = await predRound(budget);
    if (outcome !== undefined) return outcome;
  }
  throw roundsExhausted('runUntil');
}
