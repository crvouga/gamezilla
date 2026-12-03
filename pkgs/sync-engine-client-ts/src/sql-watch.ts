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

export function createSqlWatch<T extends Record<string, unknown>>(args: {
  readonly db: Pick<SqlClient, 'query'>;
  readonly bus: TableChangeBus;
  readonly query: Sql<T>;
  readonly timers: Pick<Timers, 'setTimeout' | 'clearTimeout'>;
  readonly scheduleNotify?: ScheduleNotify;
}): SqlWatchHandle<T> {
  const scheduleNotify = args.scheduleNotify ?? notifySynchronously;
  const listeners = new Set<() => void>();
  const dependencies = queryTableNames(args.query.sql);
  let snapshot: readonly T[] = [];
  let hydrated = false;
  let closed = false;
  let reading = false;
  let pending = false;
  let retryTimer: unknown = null;
  let failures = 0;

  const notify = (): void => {
    scheduleNotify(() => {
      for (const listener of listeners) listener();
    });
  };

  const retryAfterFailure = (run: () => void): void => {
    if (closed || retryTimer !== null) return;
    const delay = Math.min(
      WATCH_RETRY_FIRST_MS * 2 ** failures,
      WATCH_RETRY_MAX_MS
    );
    failures += 1;
    retryTimer = args.timers.setTimeout(() => {
      retryTimer = null;
      run();
    }, delay);
  };

  const refresh = async (): Promise<void> => {
    if (closed) return;
    if (reading) {
      pending = true;
      return;
    }
    reading = true;
    try {
      const next = await args.db.query(args.query);
      failures = 0;
      if (retryTimer !== null) args.timers.clearTimeout(retryTimer);
      retryTimer = null;
      let changed = !hydrated || snapshot.length !== next.length;
      const shared = next.map((row, index) => {
        const previous = snapshot[index];
        if (previous !== undefined && isEqual(previous, row)) return previous;
        changed = true;
        return row;
      });
      if (changed) {
        snapshot = shared;
        hydrated = true;
        notify();
      }
    } catch (error) {
      retryAfterFailure(() => {
        void refresh().catch(logWatchError);
      });
      throw error;
    } finally {
      reading = false;
      if (pending) {
        pending = false;
        void refresh().catch(logWatchError);
      }
    }
  };

  const disposeBus = args.bus.subscribe((changed) => {
    if (intersects(dependencies, changed)) {
      void refresh().catch(logWatchError);
    }
  });
  void refresh().catch(logWatchError);

  return {
    getSnapshot: () => snapshot,
    getHydrated: () => hydrated,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close: () => {
      closed = true;
      if (retryTimer !== null) args.timers.clearTimeout(retryTimer);
      retryTimer = null;
      disposeBus();
      listeners.clear();
    },
  };
}
