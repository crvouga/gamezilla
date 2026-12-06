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

export type CleanCandidate = {
  readonly scope: string;
  readonly version: number;
};

export type VersionedScopeContext = {
  readonly cleanScopes: Set<string>;
  readonly dataVersion?: () => number;
  readonly scopeVersion?: (scope: string) => number;
};

export function currentScopeVersion(
  ctx: VersionedScopeContext,
  scope: string
): number {
  return ctx.scopeVersion?.(scope) ?? ctx.dataVersion?.() ?? 0;
}

export function commitCleanScopes(
  ctx: VersionedScopeContext,
  candidates: readonly CleanCandidate[]
): void {
  for (const candidate of candidates) {
    if (candidate.version === currentScopeVersion(ctx, candidate.scope)) {
      ctx.cleanScopes.add(candidate.scope);
    }
  }
}

export type PendingEntry = {
  readonly spec: {
    readonly name: string;
    readonly params: Readonly<Record<string, unknown>>;
    readonly version?: number;
    readonly period?: string;
    readonly settleOnNetworkError?: boolean;
  };
  readonly scope: string;
  firstSync: Promise<void>;
  resolveFirst: () => void;
  firstDone: boolean;
  refs: number;
  generation: number;
  stopped: boolean;
};

export function createSweepEntry(
  spec: PendingEntry['spec'],
  scope: string
): PendingEntry {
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

export function resetSweepEntry(entry: PendingEntry): void {
  entry.stopped = false;
  if (!entry.firstDone) return;
  entry.firstDone = false;
  entry.firstSync = new Promise<void>((resolve) => {
    entry.resolveFirst = resolve;
  });
}

export function sumTableVersions(
  tables: readonly string[],
  versions: ReadonlyMap<string, number>
): number {
  let sum = 0;
  for (const table of tables) sum += versions.get(table) ?? 0;
  return sum;
}
