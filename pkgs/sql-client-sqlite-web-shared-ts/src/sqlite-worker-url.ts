export const SQLITE_WORKER_FLAGS = ['opfs-disable', 'opfs-wl-disable'] as const;

export const SQLITE_WORKER_URL = `/sql-workers/sqlite-worker.js?${SQLITE_WORKER_FLAGS.join('&')}`;

export const SQLITE_SNAPSHOT_WORKER_URL = `${SQLITE_WORKER_URL}&snapshot`;

export function sqliteWorkerUsesSnapshot(scriptUrl: string): boolean {
  return new URL(scriptUrl, 'https://localhost').searchParams.has('snapshot');
}
