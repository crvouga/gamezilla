export const SQLITE_WORKER_FLAGS = ['opfs-disable', 'opfs-wl-disable'] as const;

export const SQLITE_WORKER_URL = `/sql-workers/sqlite-worker.js?${SQLITE_WORKER_FLAGS.join('&')}`;

export const SQLITE_SNAPSHOT_WORKER_URL = `${SQLITE_WORKER_URL}&snapshot`;

export const SQLITE_WASM_URL = '/sql-workers/sqlite3.wasm';

export function sqliteWorkerUsesSnapshot(scriptUrl: string): boolean {
  return new URL(scriptUrl, 'https://localhost').searchParams.has('snapshot');
}

export function wasmBytesFromSnapshotMessage(
  data: unknown
): Uint8Array | undefined {
  if (typeof data !== 'object' || data === null || !('wasm' in data)) {
    return undefined;
  }
  const wasm: unknown = data.wasm;
  if (wasm instanceof Uint8Array) return wasm;
  if (wasm instanceof ArrayBuffer) return new Uint8Array(wasm);
  return undefined;
}
