import type { Timers } from '@pkgs/clock-shared-ts/types';
import type {
  AppLifecycle,
  AppLifecycleEvent,
} from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import { alwaysOnLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import { DEFAULT_RETENTION_LIMITS } from '@pkgs/sync-engine-snapshots-client-ts/result-retention';
import type { ScopeActivityStore } from '@pkgs/sync-engine-snapshots-client-ts/scope-activity';
import { createScopeActivity } from '@pkgs/sync-engine-snapshots-client-ts/scope-activity';
import { detachScope } from './merge';
import { createQueryNetworkRetry } from './query-network-retry';
import { createQueryRetryOutcomes } from './query-retry-outcomes';
import { raceUntilAborted } from './race-until-aborted';
import type {
  Entry,
  FlushWaiter,
  PendingSweep,
} from './subscription-runtime-entries';
import {
  createEntry,
  mergePending,
  resetFirst,
  resolveFlushWaiters,
  resolveWaiters,
  STOPPED_QUERY,
  scopeOfSpec,
} from './subscription-runtime-entries';
import type { SubscriptionSweepContext } from './subscription-runtime-sweep';
import { runSubscriptionSweep } from './subscription-runtime-sweep';
import type {
  ActiveSubscription,
  QuerySubscription,
  QuerySubscriptionSpec,
  SubscriptionRuntimeOptions,
} from './subscription-runtime-types';

export const QUERY_COALESCE_MS = 0;

export const QUERY_RECONCILE_INTERVAL_MS = 30_000;

export const HARNESS_QUERY_RECONCILE_INTERVAL_MS = 500;

export class SubscriptionRuntime {
  private readonly queryOutcomes: ReturnType<typeof createQueryRetryOutcomes>;
  private readonly entries = new Map<string, Entry>();
  private readonly changeListeners = new Set<() => void>();
  private afterSweep: ((scopes: readonly string[]) => void) | null = null;
  private readonly lifecycle: AppLifecycle;
  private readonly timers: Timers;
  private readonly queryRetry: ReturnType<typeof createQueryNetworkRetry>;
  private readonly coalesceMs: number;
  private readonly reconcileIntervalMs: number;
  private running = false;
  private foregrounded = true;
  private disposeLifecycle: (() => void) | null = null;
  private disposeBus: (() => void) | null = null;
  private pending: PendingSweep | null = null;
  private coalesceTimer: unknown = null;
  private reconcileTimer: unknown = null;
  private inFlight = false;
  private requestAbort = new AbortController();
  private inFlightScopes: readonly string[] = [];
  private flushWaiters: FlushWaiter[] = [];
  private sweepsDone = 0;
  private inFlightDrain: Array<() => void> = [];
  private readonly flushDriver: { readonly run: () => void } = {
    run: () => {
      void this.flushPending().catch(this.options.onError);
    },
  };
  private readonly cleanScopes = new Set<string>();
  private readonly resultSources = new Map<string, readonly string[]>();
  readonly activity: ScopeActivityStore = createScopeActivity();

  constructor(private readonly options: SubscriptionRuntimeOptions) {
    this.lifecycle = options.lifecycle ?? alwaysOnLifecycle();
    this.timers = options.timers;
    this.queryOutcomes = createQueryRetryOutcomes(
      this.timers,
      (scope) => this.enqueue([scope]),
      (scope, notice) =>
        this.activity.retry(scope, notice === null ? null : notice.retryAfterMs)
    );
    this.queryRetry = createQueryNetworkRetry(this.timers, () =>
      this.wakeAll()
    );
    this.coalesceMs = options.coalesceMs ?? QUERY_COALESCE_MS;
    this.reconcileIntervalMs =
      options.reconcileIntervalMs ?? QUERY_RECONCILE_INTERVAL_MS;
    this.foregrounded = this.lifecycle.isForeground();
  }

  private sweepContext(): SubscriptionSweepContext {
    const signal = this.requestAbort.signal;
    return {
      db: this.options.db,
      postQueries: async (requests) => {
        if (signal.aborted) throw STOPPED_QUERY;
        const responses = await raceUntilAborted(
          this.options.postQueries(requests),
          signal
        );
        if (responses === null) throw STOPPED_QUERY;
        return responses;
      },
      getMergeDeps: this.options.getMergeDeps,
      ...(this.options.queryRegistry !== undefined
        ? { queryRegistry: this.options.queryRegistry }
        : {}),
      onError: this.options.onError,
      onSynced: this.options.onSynced,
      onQueryNotice: (scope, notice) => this.queryOutcomes.set(scope, notice),
      activity: this.activity,
      recordSources: (scope, sources) => this.resultSources.set(scope, sources),
      pinnedScopes: () => new Set(this.entries.keys()),
      retention: this.options.retention ?? DEFAULT_RETENTION_LIMITS,
      onScopeSettled: (scope) => this.options.onScopeSettled?.(scope),
      ensureBusWatch: () => this.ensureBusWatch(),
      cleanScopes: this.cleanScopes,
      isRunning: () => this.running && !signal.aborted,
    };
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.requestAbort = new AbortController();
    this.foregrounded = this.lifecycle.isForeground();
    this.disposeLifecycle = this.lifecycle.subscribe((event) =>
      this.onLifecycle(event)
    );
    this.ensureBusWatch();
    this.startReconcileTick();
    this.enqueue('all');
  }

  private ensureBusWatch(): void {
    if (this.disposeBus !== null) return;
    try {
      this.disposeBus = this.options.getMergeDeps().bus.subscribe(() => {
        this.cleanScopes.clear();
      });
    } catch (error) {
      this.options.onError(error);
    }
  }

  stop(): void {
    this.running = false;
    this.requestAbort.abort();
    this.clearCoalesceTimer();
    this.queryRetry.reset();
    this.queryOutcomes.stop();
    this.clearReconcileTick();
    this.pending = null;
    this.cleanScopes.clear();
    this.disposeBus?.();
    this.disposeBus = null;
    this.disposeLifecycle?.();
    this.disposeLifecycle = null;
    for (const entry of this.entries.values()) entry.generation += 1;
    resolveFlushWaiters(this.flushWaiters, Number.POSITIVE_INFINITY);
  }

  async stopAndDrain(): Promise<void> {
    this.stop();
    if (!this.inFlight) return;
    await new Promise<void>((resolve) => {
      this.inFlightDrain.push(resolve);
    });
  }

  reset(): void {
    for (const entry of this.entries.values()) resetFirst(entry);
  }

  wakeAll(): void {
    if (!this.canWake()) return;
    this.enqueue('all');
  }

  bumpGenerations(): void {
    for (const entry of this.entries.values()) entry.generation += 1;
    const needRefetch = [...this.entries.values()]
      .filter((e) => !e.firstDone && !e.stopped && e.refs > 0)
      .map((e) => e.scope);
    needRefetch.push(...this.inFlightScopes);
    if (needRefetch.length > 0) this.enqueue(needRefetch);
  }

  wakeAllAndDrain(): Promise<void> {
    if (!this.canWake()) return Promise.resolve();
    this.enqueue('all');
    if (this.pending === null && !this.inFlight) return Promise.resolve();
    const after = this.sweepsDone + (this.inFlight ? 2 : 1);
    return new Promise((resolve) => {
      this.flushWaiters.push({ after, resolve });
    });
  }

  wakeScopes(scopes: readonly string[]): void {
    if (!this.running || !this.foregrounded || scopes.length === 0) return;
    this.enqueue(scopes);
  }

  wakeScope(scope: string): void {
    if (!this.running || !this.foregrounded) return;
    this.enqueue([scope]);
  }

  sourcesOf(scope: string): readonly string[] | null {
    return this.resultSources.get(scope) ?? null;
  }

  listActive(): readonly ActiveSubscription[] {
    return [...this.entries.values()].map((entry) => ({
      scope: entry.scope,
      name: entry.spec.name,
      params: entry.spec.params,
    }));
  }

  onSubscriptionsChange(cb: () => void): () => void {
    this.changeListeners.add(cb);
    return () => {
      this.changeListeners.delete(cb);
    };
  }

  setAfterSweep(cb: ((scopes: readonly string[]) => void) | null): void {
    this.afterSweep = cb;
  }

  waitForScopes(scopes?: readonly string[]): Promise<void> {
    const wanted = scopes === undefined ? null : new Set(scopes);
    const waits = [...this.entries.values()]
      .filter((entry) => wanted === null || wanted.has(entry.scope))
      .map((entry) => entry.firstSync);
    return Promise.all(waits).then(() => undefined);
  }

  subscribe(spec: QuerySubscriptionSpec): QuerySubscription {
    const entry = this.ensureEntry(spec);
    entry.refs += 1;
    entry.stopped = false;
    if (this.running && !entry.firstDone) {
      this.enqueue([entry.scope]);
    }
    this.emitSubscriptionsChange();
    const stopNotice =
      spec.onQueryNotice === undefined
        ? () => {}
        : this.queryOutcomes.subscribe(entry.scope, spec.onQueryNotice);
    return {
      waitForFirstSync: () => entry.firstSync,
      unsubscribe: () => {
        stopNotice();
        this.unsubscribe(entry);
      },
    };
  }

  private canWake(): boolean {
    const visible = this.lifecycle.isForeground();
    const online = this.lifecycle.isOnline();
    return this.running && visible && this.foregrounded && online;
  }

  private onLifecycle(event: AppLifecycleEvent): void {
    if (event === 'foreground') {
      this.foregrounded = true;
      this.startReconcileTick();
      this.wakeAll();
      return;
    }
    if (event === 'background') {
      this.foregrounded = false;
      this.clearCoalesceTimer();
      return;
    }
    if (event === 'online') {
      if (this.foregrounded) {
        this.startReconcileTick();
        this.wakeAll();
      }
      return;
    }
    if (event === 'offline') {
      this.clearCoalesceTimer();
    }
  }

  private startReconcileTick(): void {
    if (this.reconcileTimer !== null) return;
    if (this.reconcileIntervalMs <= 0) return;
    if (!this.running) return;
    this.reconcileTimer = this.timers.setInterval(() => {
      this.wakeAll();
    }, this.reconcileIntervalMs);
  }

  private clearReconcileTick(): void {
    if (this.reconcileTimer === null) return;
    this.timers.clearInterval(this.reconcileTimer);
    this.reconcileTimer = null;
  }

  private ensureEntry(spec: QuerySubscriptionSpec): Entry {
    const key = scopeOfSpec(spec, this.options.actorId());
    const existing = this.entries.get(key);
    if (existing !== undefined) return existing;
    const entry = createEntry(spec, key);
    this.entries.set(key, entry);
    this.emitSubscriptionsChange();
    return entry;
  }

  private unsubscribe(entry: Entry): void {
    entry.refs = Math.max(0, entry.refs - 1);
    if (entry.refs > 0) return;
    entry.generation += 1;
    this.entries.delete(entry.scope);
    this.queryOutcomes.remove(entry.scope);
    this.activity.forget(entry.scope);
    this.emitSubscriptionsChange();
    void detachScope(this.options.getMergeDeps(), entry.scope).catch(
      this.options.onError
    );
  }

  private enqueue(scopes: 'all' | Iterable<string>): void {
    if (!this.running || !this.foregrounded) return;
    this.pending = mergePending(this.pending, scopes);
    this.scheduleFlush();
  }

  private scheduleFlush(): void {
    if (this.coalesceTimer !== null || this.inFlight) return;
    if (this.coalesceMs <= 0) {
      this.coalesceTimer = 'microtask';
      void Promise.resolve().then(() => {
        if (this.coalesceTimer !== 'microtask') return;
        this.coalesceTimer = null;
        this.flushDriver.run();
      });
      return;
    }
    this.coalesceTimer = this.timers.setTimeout(() => {
      this.coalesceTimer = null;
      this.flushDriver.run();
    }, this.coalesceMs);
  }

  private settleFlushWaiters(): void {
    resolveFlushWaiters(this.flushWaiters, Number.POSITIVE_INFINITY);
  }

  private activeSweepEntries(pending: PendingSweep): Entry[] {
    const entries = this.listSweepEntries();
    return pending === 'all'
      ? entries
      : entries.filter((e) => pending.has(e.scope));
  }

  private async flushPending(): Promise<void> {
    if (!this.running || !this.foregrounded) {
      this.settleFlushWaiters();
      return;
    }
    if (this.inFlight) return;
    const pending = this.pending;
    if (pending === null) {
      this.settleFlushWaiters();
      return;
    }
    this.pending = null;
    const active = this.activeSweepEntries(pending);
    if (active.length === 0) {
      this.settleFlushWaiters();
      return;
    }
    await this.runSweep(pending, active);
  }

  private async runSweep(
    pending: PendingSweep,
    active: Entry[]
  ): Promise<void> {
    this.inFlight = true;
    this.inFlightScopes = active.map((e) => e.scope);
    const ctx = this.sweepContext();
    try {
      this.activity.begin(this.inFlightScopes);
      this.options.onSweepStarted?.(active.map((entry) => entry.scope));
      await runSubscriptionSweep(ctx, active);
      if (ctx.isRunning()) this.completeSweep(pending, active);
    } catch (error) {
      if (error !== STOPPED_QUERY) {
        if (ctx.isRunning()) this.queryRetry.failed(error);
        this.options.onError(error);
      }
    } finally {
      this.endSweep();
    }
  }

  private completeSweep(pending: PendingSweep, active: Entry[]): void {
    if (pending === 'all') this.queryRetry.reset();
    this.afterSweep?.(
      active
        .filter((e) => !this.queryOutcomes.failed(e.scope))
        .map((e) => e.scope)
    );
  }

  private endSweep(): void {
    this.activity.end(this.inFlightScopes);
    this.inFlight = false;
    this.inFlightScopes = [];
    this.sweepsDone += 1;
    resolveWaiters(this.inFlightDrain);
    resolveFlushWaiters(this.flushWaiters, this.sweepsDone);
    if (this.pending !== null) this.scheduleFlush();
  }

  private listSweepEntries(): Entry[] {
    return [...this.entries.values()].filter((e) => !e.stopped && e.refs > 0);
  }

  private emitSubscriptionsChange(): void {
    for (const cb of [...this.changeListeners]) {
      try {
        cb();
      } catch (error) {
        this.options.onError(error);
      }
    }
  }

  private clearCoalesceTimer(): void {
    if (this.coalesceTimer === null) return;
    if (this.coalesceTimer !== 'microtask') {
      this.timers.clearTimeout(this.coalesceTimer);
    }
    this.coalesceTimer = null;
  }
}
