// @io-wall-ok storage
import { SnapshotDatabase } from '@pkgs/sql-client-sqlite-web-client-ts/snapshot-database';
import type { Sqlite3Static } from '@pkgs/sql-client-sqlite-web-shared-ts/oo1-sql-client';
import {
  Oo1SqlClient,
  openMemoryDb,
} from '@pkgs/sql-client-sqlite-web-shared-ts/oo1-sql-client';
import type {
  SqliteWorkerBackend,
  SqliteWorkerOpenedDatabase,
} from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-host';
import { assertDatabaseName } from '@pkgs/sql-root-shared-ts/assert-database-name';

const DATABASE = 'sqlite-snapshot';
const STORE = 'bytes';

export type SnapshotStore = {
  read: (name: string) => Promise<Uint8Array | undefined>;
  write: (name: string, bytes: Uint8Array) => Promise<void>;
  remove: (name: string) => Promise<void>;
};

function rejected(request: { readonly error: DOMException | null }): Error {
  return request.error ?? new Error('snapshot request failed');
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = (event) => {
      event.preventDefault();
      reject(rejected(request));
    };
  });
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('Durable SQLite requires IndexedDB'));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE);
      }
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = (event) => {
      event.preventDefault();
      reject(rejected(request));
    };
  });
}

function bytesOf(value: unknown): Uint8Array | undefined {
  if (value === undefined) return undefined;
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new Error('snapshot record is not bytes');
}

function transact<T>(
  database: IDBDatabase,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const tx = database.transaction(STORE, mode);
  return requestResult(run(tx.objectStore(STORE)));
}

export function indexedDbSnapshotStore(): SnapshotStore {
  const database = openDatabase();
  return {
    read: async (name) =>
      bytesOf(
        await transact(await database, 'readonly', (store) => store.get(name))
      ),
    write: async (name, bytes) => {
      const copy = new Uint8Array(bytes);
      await transact(await database, 'readwrite', (store) =>
        store.put(copy, name)
      );
    },
    remove: async (name) => {
      await transact(await database, 'readwrite', (store) =>
        store.delete(name)
      );
    },
  };
}

export const SNAPSHOT_VFS_NAME = 'snapshot';

export class SnapshotSqliteBackend implements SqliteWorkerBackend {
  constructor(
    private readonly sqlite3: Sqlite3Static,
    private readonly store: SnapshotStore
  ) {}

  async open(dbName: string): Promise<SqliteWorkerOpenedDatabase> {
    assertDatabaseName(dbName);
    return this.opened(dbName, await this.store.read(dbName));
  }

  async wipe(dbName: string): Promise<void> {
    assertDatabaseName(dbName);
    await this.store.remove(dbName);
  }

  private opened(
    dbName: string,
    bytes: Uint8Array | undefined
  ): SqliteWorkerOpenedDatabase {
    const db = new Oo1SqlClient({
      sqlite3: this.sqlite3,
      db: openMemoryDb(this.sqlite3, bytes),
      reopenFromBytes: (next) =>
        Promise.resolve(openMemoryDb(this.sqlite3, next)),
    });
    return {
      db: new SnapshotDatabase(db, () =>
        this.store.write(dbName, db.exportDatabaseBytes())
      ),
      persistent: true,
      vfs: SNAPSHOT_VFS_NAME,
    };
  }
}
