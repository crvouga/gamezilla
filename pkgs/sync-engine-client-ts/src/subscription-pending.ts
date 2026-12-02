/** Pending-sweep bookkeeping for the subscription runtime: which scopes need a flush, and who waits for one. */

export type PendingSweep = 'all' | Set<string>;

export type FlushWaiter = {
  readonly after: number;
  readonly resolve: () => void;
};

export function mergePending(
  current: PendingSweep | null,
  next: 'all' | Iterable<string>
): PendingSweep {
  if (next === 'all' || current === 'all') return 'all';
  const set = current ?? new Set<string>();
  for (const scope of next) set.add(scope);
  return set;
}

export function resolveWaiters(waiters: Array<() => void>): void {
  if (waiters.length === 0) return;
  const pending = waiters.splice(0);
  for (const resolve of pending) resolve();
}

export function resolveFlushWaiters(
  waiters: FlushWaiter[],
  sweepsDone: number
): void {
  for (let i = waiters.length - 1; i >= 0; i -= 1) {
    const waiter = waiters[i];
    if (waiter === undefined || waiter.after > sweepsDone) continue;
    waiters.splice(i, 1);
    waiter.resolve();
  }
}
