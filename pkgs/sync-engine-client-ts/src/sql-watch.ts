import type { Timers } from '@pkgs/clock-shared-ts/types';
import { isEqual } from '@pkgs/equal-shared-ts/is-equal';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';

import type { TableChangeBus } from './table-change-bus';

export type ScheduleNotify = (notify: () => void) => void;

export const WATCH_RETRY_FIRST_MS = 250;
export const WATCH_RETRY_MAX_MS = 5000;

export const notifySynchronously: ScheduleNotify = (notify) => notify();

export type SqlWatchHandle<T extends Record<string, unknown>> = {
  readonly getSnapshot: () => readonly T[];
  readonly getHydrated: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
  readonly close: () => void;
};

export function queryTableNames(sqlText: string): ReadonlySet<string> {
  const tables = new Set<string>();
  const matcher = /\b(?:FROM|JOIN)\s+["`[]?([a-z_][a-z0-9_]*)/giu;
  for (const match of sqlText.matchAll(matcher)) {
    const table = match[1];
    if (table !== undefined) tables.add(table);
  }
  return tables;
}

function intersects(
  dependencies: ReadonlySet<string>,
  changed: ReadonlySet<string>
): boolean {
  if (dependencies.size === 0) return true;
  for (const table of changed) {
    if (dependencies.has(table)) return true;
  }
  return false;
}

function logWatchError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`SQL watch refresh failed: ${message}`);
}

export type SqlWatchArgs<T extends Record<string, unknown>> = {
  readonly db: Pick<SqlClient, 'query'>;
  readonly bus: TableChangeBus;
  readonly query: Sql<T>;
  readonly timers: Pick<Timers, 'setTimeout' | 'clearTimeout'>;
  readonly scheduleNotify?: ScheduleNotify;
  /** Warm snapshot from a prior watch whose dependency tables have not changed. */
  readonly initialSnapshot?: readonly T[] | undefined;
};

type WatchState<T extends Record<string, unknown>> = {
  readonly args: SqlWatchArgs<T>;
  readonly scheduleNotify: ScheduleNotify;
  readonly listeners: Set<() => void>;
  readonly dependencies: ReadonlySet<string>;
  readonly rerun: () => void;
  snapshot: readonly T[];
  hydrated: boolean;
  closed: boolean;
  reading: boolean;
  pending: boolean;
  retryTimer: unknown;
  failures: number;
};

function notifyListeners<T extends Record<string, unknown>>(
  watch: WatchState<T>
): void {
  watch.scheduleNotify(() => {
    for (const listener of watch.listeners) listener();
  });
}

function scheduleRetry<T extends Record<string, unknown>>(
  watch: WatchState<T>
): void {
  if (watch.closed || watch.retryTimer !== null) return;
  const delay = Math.min(
    WATCH_RETRY_FIRST_MS * 2 ** watch.failures,
    WATCH_RETRY_MAX_MS
  );
  watch.failures += 1;
  watch.retryTimer = watch.args.timers.setTimeout(() => {
    watch.retryTimer = null;
    watch.rerun();
  }, delay);
}

function publishRows<T extends Record<string, unknown>>(
  watch: WatchState<T>,
  next: readonly T[]
): void {
  let changed = !watch.hydrated || watch.snapshot.length !== next.length;
  const shared = next.map((row, index) => {
    const previous = watch.snapshot[index];
    if (previous !== undefined && isEqual(previous, row)) return previous;
    changed = true;
    return row;
  });
  if (!changed) return;
  watch.snapshot = shared;
  watch.hydrated = true;
  notifyListeners(watch);
}

function applyRead<T extends Record<string, unknown>>(
  watch: WatchState<T>,
  next: readonly T[]
): void {
  watch.failures = 0;
  if (watch.retryTimer !== null)
    watch.args.timers.clearTimeout(watch.retryTimer);
  watch.retryTimer = null;
  publishRows(watch, next);
}

async function refreshWatch<T extends Record<string, unknown>>(
  watch: WatchState<T>
): Promise<void> {
  if (watch.closed) return;
  if (watch.reading) {
    watch.pending = true;
    return;
  }
  watch.reading = true;
  try {
    applyRead(watch, await watch.args.db.query(watch.args.query));
  } catch (error) {
    scheduleRetry(watch);
    throw error;
  } finally {
    watch.reading = false;
    if (watch.pending) {
      watch.pending = false;
      watch.rerun();
    }
  }
}

function closeWatch<T extends Record<string, unknown>>(
  watch: WatchState<T>,
  disposeBus: () => void
): void {
  watch.closed = true;
  if (watch.retryTimer !== null)
    watch.args.timers.clearTimeout(watch.retryTimer);
  watch.retryTimer = null;
  disposeBus();
  watch.listeners.clear();
}

export function createSqlWatch<T extends Record<string, unknown>>(
  args: SqlWatchArgs<T>
): SqlWatchHandle<T> {
  const hasWarmSnapshot = args.initialSnapshot !== undefined;
  const watch: WatchState<T> = {
    args,
    scheduleNotify: args.scheduleNotify ?? notifySynchronously,
    listeners: new Set<() => void>(),
    dependencies: queryTableNames(args.query.sql),
    rerun: () => {
      void refreshWatch(watch).catch(logWatchError);
    },
    snapshot: args.initialSnapshot ?? [],
    hydrated: hasWarmSnapshot,
    closed: false,
    reading: false,
    pending: false,
    retryTimer: null,
    failures: 0,
  };
  const disposeBus = args.bus.subscribe((changed) => {
    if (intersects(watch.dependencies, changed)) watch.rerun();
  });
  if (!hasWarmSnapshot) watch.rerun();

  return {
    getSnapshot: () => watch.snapshot,
    getHydrated: () => watch.hydrated,
    subscribe: (listener) => {
      watch.listeners.add(listener);
      return () => watch.listeners.delete(listener);
    },
    close: () => closeWatch(watch, disposeBus),
  };
}
