import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  resultScopeQualifier,
  scopeHash,
} from '@pkgs/sync-engine-shared-ts/canonical';
import type { SweepEntry } from './subscription-runtime-sweep';
import type { QuerySubscriptionSpec } from './subscription-runtime-types';

export type Entry = SweepEntry;

export type PendingSweep = 'all' | Set<string>;

export const STOPPED_QUERY = new Error('Subscription query lifecycle stopped');

export function scopeOfSpec(
  spec: QuerySubscriptionSpec,
  actorId: string
): string {
  return scopeHash(
    spec.name,
    spec.params,
    spec.version === undefined
      ? undefined
      : resultScopeQualifier({
          version: spec.version,
          period: spec.period ?? null,
          actorId,
        })
  );
}

export function createEntry(spec: QuerySubscriptionSpec, scope: string): Entry {
  let resolveFirst = (): void => undefined;
  const firstSync = new Promise<void>((resolve) => {
    resolveFirst = resolve;
  });
  return {
    spec,
    scope,
    firstSync,
    resolveFirst,
    firstDone: false,
    refs: 0,
    generation: 0,
    stopped: false,
  };
}

export function resetFirst(entry: Entry): void {
  entry.stopped = false;
  if (!entry.firstDone) return;
  entry.firstDone = false;
  entry.firstSync = new Promise<void>((resolve) => {
    entry.resolveFirst = resolve;
  });
}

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

export type FlushWaiter = {
  readonly after: number;
  readonly resolve: () => void;
};

export function resolveFlushWaiters(
  waiters: FlushWaiter[],
  sweepsDone: number
): void {
  for (let i = waiters.length - 1; i >= 0; i -= 1) {
    const waiter = present(waiters[i], 'waiters[i]');
    if (waiter.after > sweepsDone) continue;
    waiters.splice(i, 1);
    waiter.resolve();
  }
}
