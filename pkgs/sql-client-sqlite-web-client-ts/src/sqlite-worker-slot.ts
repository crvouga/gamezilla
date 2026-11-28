import type { SqliteWorkerHandle } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-sql-owner';

/**
 * Holds at most one sqlite-wasm worker started before any database is known,
 * so its script fetch and WASM compile overlap the application's own load.
 * A booting worker opens nothing (OPFS is touched only by `open`), so the
 * first {@link SqliteWorkerSlot.spawn} can adopt it for any database.
 */
export type SqliteWorkerSlot = {
  /** Start the idle worker. Only the first call of the page does anything. */
  warm: () => void;
  /** The warm worker if it is healthy and unclaimed, otherwise a new one. */
  spawn: (dbName: string) => SqliteWorkerHandle;
  /** Terminate the warm worker if nothing claimed it. */
  discard: () => void;
};

type WarmWorker = { readonly handle: SqliteWorkerHandle; failed: boolean };

export function createSqliteWorkerSlot(
  start: (name: string) => SqliteWorkerHandle
): SqliteWorkerSlot {
  let warmed = false;
  let warm: WarmWorker | null = null;

  const take = (): WarmWorker | null => {
    const entry = warm;
    warm = null;
    if (entry !== null) entry.handle.onerror = null;
    return entry;
  };

  return {
    warm: () => {
      if (warmed) return;
      warmed = true;
      try {
        const entry: WarmWorker = { handle: start('sqlite'), failed: false };
        // A script that failed to load is replaced, so the real open sees
        // its own load error instead of one fired before anyone listened.
        entry.handle.onerror = () => {
          entry.failed = true;
        };
        warm = entry;
      } catch {
        // The real open starts its own worker and reports the failure.
      }
    },
    spawn: (dbName) => {
      const entry = take();
      if (entry !== null && !entry.failed) return entry.handle;
      entry?.handle.terminate();
      return start(`sqlite:${dbName}`);
    },
    discard: () => {
      take()?.handle.terminate();
    },
  };
}
