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

export type SnapshotStore = {
  read: (name: string) => Promise<Uint8Array | undefined>;
  write: (name: string, bytes: Uint8Array) => Promise<void>;
  remove: (name: string) => Promise<void>;
};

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
