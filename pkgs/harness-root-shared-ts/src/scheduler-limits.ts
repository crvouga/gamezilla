import { present } from '@pkgs/assert-root-shared-ts/present';
import type { VirtualClock } from './clock';
import type { Task } from './scheduler-types';

export function assertQuiescentBudget(args: {
  readonly steps: number;
  readonly maxSteps: number;
  readonly clock: VirtualClock;
  readonly start: number;
  readonly maxVirtualMs: number;
}): void {
  if (args.steps >= args.maxSteps) {
    throw new Error(`Scheduler.runUntilQuiescent: maxSteps ${args.maxSteps}`);
  }
  if (args.clock.now() - args.start > args.maxVirtualMs) {
    throw new Error(
      `Scheduler.runUntilQuiescent: maxVirtualMs ${args.maxVirtualMs}`
    );
  }
}

export function advanceToNextDue(heap: Task[], clock: VirtualClock): void {
  if (heap.length === 0) return;
  if (present(heap[0], 'heap[0]').at > clock.now())
    clock.set(present(heap[0], 'heap[0]').at);
}

export function withinRunUntilBudget(args: {
  readonly steps: number;
  readonly maxSteps: number;
  readonly clock: VirtualClock;
  readonly start: number;
  readonly maxVirtualMs: number;
}): boolean {
  if (args.steps >= args.maxSteps) return false;
  if (args.clock.now() - args.start > args.maxVirtualMs) return false;
  return true;
}

function describeHeap(heap: readonly Task[]): string {
  const counts = new Map<string, number>();
  for (const task of heap) {
    counts.set(task.label, (counts.get(task.label) ?? 0) + 1);
  }
  const top = [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([label, count]) => `${label}\u00d7${String(count)}`)
    .join(', ');
  return top.length > 0 ? top : '(none)';
}

export const MAX_DRAIN_STEPS = 100_000;

export type DrainBudget = { steps: number };

export function assertDrainBudget(
  budget: DrainBudget,
  heap: readonly Task[]
): void {
  if (budget.steps < MAX_DRAIN_STEPS) return;
  throw new Error(
    `Scheduler: drain fired ${String(MAX_DRAIN_STEPS)} tasks without settling — ` +
      'a task is rescheduling itself at the same virtual instant. ' +
      `Pending: ${describeHeap(heap)}`
  );
}
