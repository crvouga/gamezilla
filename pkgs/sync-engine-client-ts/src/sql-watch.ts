import type { Timers } from '@pkgs/clock-shared-ts/types';
import { isEqual } from '@pkgs/equal-shared-ts/is-equal';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';

import type { TableChangeBus } from './table-change-sql-client';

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

function queryTableNames(sqlText: string): ReadonlySet<string> {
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

type WatchDriver = {
  readonly run: () => void;
};

type WatchStore<T> = {
  snapshot: readonly T[];
  hydrated: boolean;
  closed: boolean;
  reading: boolean;
  pending: boolean;
  retryTimer: unknown;
  failures: number;
};

type WatchEnv<T extends Record<string, unknown>> = {
  readonly db: Pick<SqlClient, 'query'>;
  readonly query: Sql<T>;
  readonly timers: Pick<Timers, 'setTimeout' | 'clearTimeout'>;
  readonly scheduleNotify: ScheduleNotify;
  readonly listeners: Set<() => void>;
  readonly store: WatchStore<T>;
  readonly driver: WatchDriver;
};

function notifyListeners<T extends Record<string, unknown>>(
  env: WatchEnv<T>
): void {
  env.scheduleNotify(() => {
    for (const listener of env.listeners) listener();
  });
}

function clearRetryTimer<T extends Record<string, unknown>>(
  env: WatchEnv<T>
): void {
  if (env.store.retryTimer !== null) {
    env.timers.clearTimeout(env.store.retryTimer);
  }
  env.store.retryTimer = null;
}

function scheduleRetry<T extends Record<string, unknown>>(
  env: WatchEnv<T>
): void {
  const { store } = env;
  if (store.closed || store.retryTimer !== null) return;
  const delay = Math.min(
    WATCH_RETRY_FIRST_MS * 2 ** store.failures,
    WATCH_RETRY_MAX_MS
  );
  store.failures += 1;
  store.retryTimer = env.timers.setTimeout(() => {
    store.retryTimer = null;
    env.driver.run();
  }, delay);
}

/** Replaces the snapshot with `next`, reusing unchanged rows; true when anything changed. */
function applyRows<T extends Record<string, unknown>>(
  store: WatchStore<T>,
  next: readonly T[]
): boolean {
  let changed = !store.hydrated || store.snapshot.length !== next.length;
  const shared = next.map((row, index) => {
    const previous = store.snapshot[index];
    if (previous !== undefined && isEqual(previous, row)) return previous;
    changed = true;
    return row;
  });
  if (!changed) return false;
  store.snapshot = shared;
  store.hydrated = true;
  return true;
}

async function refresh<T extends Record<string, unknown>>(
  env: WatchEnv<T>
): Promise<void> {
  const { store } = env;
  if (store.closed) return;
  if (store.reading) {
    store.pending = true;
    return;
  }
  store.reading = true;
  try {
    const next = await env.db.query(env.query);
    store.failures = 0;
    clearRetryTimer(env);
    if (applyRows(store, next)) notifyListeners(env);
  } catch (error) {
    scheduleRetry(env);
    throw error;
  } finally {
    store.reading = false;
    if (store.pending) {
      store.pending = false;
      env.driver.run();
    }
  }
}

export function createSqlWatch<T extends Record<string, unknown>>(args: {
  readonly db: Pick<SqlClient, 'query'>;
  readonly bus: TableChangeBus;
  readonly query: Sql<T>;
  readonly timers: Pick<Timers, 'setTimeout' | 'clearTimeout'>;
  readonly scheduleNotify?: ScheduleNotify;
}): SqlWatchHandle<T> {
  const dependencies = queryTableNames(args.query.sql);
  const env: WatchEnv<T> = {
    db: args.db,
    query: args.query,
    timers: args.timers,
    scheduleNotify: args.scheduleNotify ?? notifySynchronously,
    listeners: new Set<() => void>(),
    store: {
      snapshot: [],
      hydrated: false,
      closed: false,
      reading: false,
      pending: false,
      retryTimer: null,
      failures: 0,
    },
    driver: {
      run: () => {
        void refresh(env).catch(logWatchError);
      },
    },
  };
  const disposeBus = args.bus.subscribe((changed) => {
    if (intersects(dependencies, changed)) env.driver.run();
  });
  env.driver.run();

  return {
    getSnapshot: () => env.store.snapshot,
    getHydrated: () => env.store.hydrated,
    subscribe: (listener) => {
      env.listeners.add(listener);
      return () => env.listeners.delete(listener);
    },
    close: () => {
      env.store.closed = true;
      clearRetryTimer(env);
      disposeBus();
      env.listeners.clear();
    },
  };
}
