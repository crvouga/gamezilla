import type { SqliteWorkerHandle } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-sql-owner';

// A failed speculative start. The slot stays empty, and the next spawn starts
// its own worker, which reports any failure as a normal open error.
export type WarmFailure = { readonly error: unknown };

export type SqliteWorkerSlot = {
  warm: () => WarmFailure | null;
  spawn: (dbName: string) => SqliteWorkerHandle;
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
    warm: (): WarmFailure | null => {
      if (warmed) return null;
      warmed = true;
      try {
        const entry: WarmWorker = { handle: start('sqlite'), failed: false };
        entry.handle.onerror = () => {
          entry.failed = true;
        };
        warm = entry;
        return null;
      } catch (error: unknown) {
        return { error };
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
