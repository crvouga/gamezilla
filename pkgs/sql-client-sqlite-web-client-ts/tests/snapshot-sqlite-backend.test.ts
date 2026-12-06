import { expect, test } from 'bun:test';
import type { SnapshotStore } from '@pkgs/sql-client-sqlite-web-client-ts/indexed-db-snapshot-store';
import {
  SNAPSHOT_VFS_NAME,
  SnapshotSqliteBackend,
} from '@pkgs/sql-client-sqlite-web-client-ts/snapshot-sqlite-backend';
import type { Sqlite3Static } from '@pkgs/sql-client-sqlite-web-shared-ts/oo1-sql-client';
import {
  createSqliteWorkerRpc,
  createSqliteWorkerSqlClient,
} from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-client';
import type { SqliteWorkerBackend } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-host';
import {
  attachSqliteWorkerHost,
  createSqliteWorkerHost,
} from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-host';
import type { SqliteWorkerHandle } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-sql-owner';
import sql from '@pkgs/sql-root-shared-ts/sql';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

const DB = 'user_test';

function mapStore(): SnapshotStore & { readonly writes: () => number } {
  const saved = new Map<string, Uint8Array>();
  let writes = 0;
  return {
    writes: () => writes,
    read: (name) => {
      const found = saved.get(name);
      return Promise.resolve(found === undefined ? undefined : found.slice());
    },
    write: (name, bytes) => {
      writes += 1;
      saved.set(name, bytes.slice());
      return Promise.resolve();
    },
    remove: (name) => {
      saved.delete(name);
      return Promise.resolve();
    },
  };
}

function fakeWorker(backend: SqliteWorkerBackend): SqliteWorkerHandle {
  const channel = new MessageChannel();
  const host = createSqliteWorkerHost(backend);
  const detach = attachSqliteWorkerHost(channel.port2, host);
  const caller = channel.port1;
  caller.start();
  channel.port2.start();
  let onerror: ((event: ErrorEvent) => void) | null = null;
  return {
    postMessage: (message) => caller.postMessage(message),
    get onmessage() {
      return caller.onmessage;
    },
    set onmessage(handler) {
      caller.onmessage = handler;
    },
    get onerror() {
      return onerror;
    },
    set onerror(handler) {
      onerror = handler;
    },
    terminate: () => {
      detach();
      void host.dispose();
      caller.close();
      channel.port2.close();
    },
  };
}

async function openClient(backend: SqliteWorkerBackend) {
  const handle = fakeWorker(backend);
  const rpc = createSqliteWorkerRpc(handle);
  const opened = await rpc.request('open', { dbName: DB });
  const client = createSqliteWorkerSqlClient({
    rpc,
    onDisconnect: () => Promise.resolve(),
  });
  return { handle, rpc, opened, client };
}

test('a committed row survives a new open and a wipe removes it', async () => {
  const sqlite: Sqlite3Static = await sqlite3InitModule();
  const store = mapStore();
  const backend = new SnapshotSqliteBackend(sqlite, store);
  const first = await openClient(backend);
  expect(first.opened).toEqual({ persistent: true, vfs: SNAPSHOT_VFS_NAME });
  await first.client.run(
    sql`CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT)`
  );
  const beforeCommit = store.writes();
  await first.client.transaction(async (tx) => {
    await tx.run(sql`INSERT INTO t (name) VALUES (${'a'})`);
  });
  expect(store.writes()).toBe(beforeCommit + 1);
  first.handle.terminate();

  const second = await openClient(backend);
  const rows = await second.client.query<{ id: number; name: string }>(
    sql`SELECT id, name FROM t`
  );
  expect(rows).toEqual([{ id: 1, name: 'a' }]);
  await second.rpc.request('resetStore', { dbName: DB });
  const wiped = await second.rpc.request('open', { dbName: DB });
  expect(wiped.persistent).toBe(true);
  const client = createSqliteWorkerSqlClient({
    rpc: second.rpc,
    onDisconnect: () => Promise.resolve(),
  });
  const again = await client.query<{ name: string }>(
    sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 't'`
  );
  expect(again).toEqual([]);
  second.handle.terminate();
});

test('an uncommitted insert is dropped when the worker stops', async () => {
  const sqlite: Sqlite3Static = await sqlite3InitModule();
  const store = mapStore();
  const backend = new SnapshotSqliteBackend(sqlite, store);
  const first = await openClient(backend);
  await first.client.run(
    sql`CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT)`
  );
  const written = store.writes();
  await first.client.run(sql`BEGIN`);
  await first.client.run(sql`INSERT INTO t (name) VALUES (${'a'})`);
  expect(store.writes()).toBe(written);
  first.handle.terminate();

  const second = await openClient(backend);
  const rows = await second.client.query<{ name: string }>(
    sql`SELECT name FROM t`
  );
  expect(rows).toEqual([]);
  second.handle.terminate();
});
