export const SQLITE_WORKER_FLAGS = ['opfs-disable', 'opfs-wl-disable'] as const;

export const SQLITE_WORKER_URL = `/sql-workers/sqlite-worker.js?${SQLITE_WORKER_FLAGS.join('&')}`;
