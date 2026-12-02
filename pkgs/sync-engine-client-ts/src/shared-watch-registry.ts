import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { ScheduleNotify } from './sql-watch';
import { createSqlWatch } from './sql-watch';
import type { WatchSubscription } from './sync-engine-port';
import type { TableChangeBus } from './table-change-bus';

function isRowObject(value: unknown): boolean {
  return typeof value === 'object' && value !== null;
}

/**
 * Runtime check that every value is a row object. The `Sql<T>` row constraint
 * promises no more than that, so this is the narrowing the types can state.
 */
export function isRowRecords<T extends Record<string, unknown>>(
  rows: readonly unknown[]
): rows is T[] {
  return rows.every(isRowObject);
}

function watchQueryKey(sql: string, paramsKey: string): string {
  return `${sql}\0${paramsKey}`;
}

export type WatchSqlHandle<
  T extends Record<string, unknown> = Record<string, unknown>,
> = {
  getSnapshot(): readonly T[];
  getHydrated(): boolean;
  subscribe(listener: () => void): () => void;
  close(): void;
};

type RegistryEntry = {
  readonly handle: WatchSqlHandle;
  readonly listeners: Set<() => void>;
  disposeHandleSub: () => void;
  refCount: number;
};

type OpenWatchSql = (query: Sql<Record<string, unknown>>) => WatchSqlHandle;

function getOrCreateEntry(
  entries: Map<string, RegistryEntry>,
  open: OpenWatchSql,
  query: Sql<Record<string, unknown>>
): RegistryEntry {
  const key = watchQueryKey(query.sql, JSON.stringify(query.values));
  const existing = entries.get(key);
  if (existing !== undefined) {
    return existing;
  }
  const handle = open(query);
  const listeners = new Set<() => void>();
  const entry: RegistryEntry = {
    handle,
    listeners,
    refCount: 0,
    disposeHandleSub: handle.subscribe(() => {
      for (const listener of listeners) {
        listener();
      }
    }),
  };
  entries.set(key, entry);
  return entry;
}

function createWatchSubscription<T extends Record<string, unknown>>(
  entries: Map<string, RegistryEntry>,
  open: OpenWatchSql,
  query: Sql<T>
): WatchSubscription<readonly T[]> {
  const key = watchQueryKey(query.sql, JSON.stringify(query.values));
  let cachedSnapshot: readonly T[] = [];
  let cachedHydrated = false;

  const syncCacheFromEntry = (): void => {
    const entry = entries.get(key);
    if (entry === undefined) return;
    const snapshot = entry.handle.getSnapshot();
    if (!isRowRecords<T>(snapshot)) {
      throw new TypeError(`watch snapshot for ${key} holds a non-row value`);
    }
    cachedSnapshot = snapshot;
    cachedHydrated = entry.handle.getHydrated();
  };

  return {
    getSnapshot: () => {
      syncCacheFromEntry();
      return cachedSnapshot;
    },
    getHydrated: () => {
      syncCacheFromEntry();
      return cachedHydrated;
    },
    subscribe: (listener) => {
      const entry = getOrCreateEntry(entries, open, query);
      entry.refCount += 1;
      const wrapped = (): void => {
        syncCacheFromEntry();
        listener();
      };
      entry.listeners.add(wrapped);
      return () => {
        entry.listeners.delete(wrapped);
        entry.refCount -= 1;
        if (entry.refCount <= 0) {
          syncCacheFromEntry();
          entry.disposeHandleSub();
          entry.handle.close();
          entries.delete(key);
        }
      };
    },
  };
}

export function createSharedWatchRegistry(open: OpenWatchSql): {
  watch<T extends Record<string, unknown>>(
    query: Sql<T>
  ): WatchSubscription<readonly T[]>;
} {
  const entries = new Map<string, RegistryEntry>();
  return {
    watch<T extends Record<string, unknown>>(
      query: Sql<T>
    ): WatchSubscription<readonly T[]> {
      return createWatchSubscription(entries, open, query);
    },
  };
}

export function createSqlWatchRegistry(args: {
  readonly db: SqlClient;
  readonly bus: TableChangeBus;
  readonly timers: Pick<Timers, 'setTimeout' | 'clearTimeout'>;
  readonly scheduleNotify: ScheduleNotify | undefined;
}) {
  return createSharedWatchRegistry((query) =>
    createSqlWatch({
      db: args.db,
      bus: args.bus,
      query,
      timers: args.timers,
      ...(args.scheduleNotify === undefined
        ? {}
        : { scheduleNotify: args.scheduleNotify }),
    })
  );
}
