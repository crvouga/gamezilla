import type {
  PreparedStatement,
  RunResult,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { snapshotStep } from '@pkgs/sql-client-sqlite-web-client-ts/ios-snapshot';
import type { Oo1SqlClient } from '@pkgs/sql-client-sqlite-web-shared-ts/oo1-sql-client';
import type { SqliteWorkerDatabase } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-host';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';

export class SnapshotDatabase implements SqliteWorkerDatabase {
  private depth = 0;

  constructor(
    private readonly db: Oo1SqlClient,
    private readonly persist: () => Promise<void>
  ) {}

  connect(): Promise<void> {
    return this.db.connect();
  }

  disconnect(): Promise<void> {
    return this.db.disconnect();
  }

  query<T extends Record<string, unknown>>(query: Sql<T>): Promise<T[]> {
    return this.db.query(query);
  }

  async run(query: Sql<unknown>): Promise<RunResult> {
    const before = this.depth;
    const result = await this.db.run(query);
    const step = snapshotStep(query.sql, before);
    this.depth = step.depth;
    if (step.store) await this.persist();
    return result;
  }

  async transaction<T>(fn: (tx: SqlClient) => Promise<T>): Promise<T> {
    const result = await this.db.transaction(fn);
    await this.persist();
    return result;
  }

  prepare<T extends Record<string, unknown>>(
    query: Sql<T>
  ): PreparedStatement<T> {
    return this.db.prepare(query);
  }

  exportDatabaseBytes(): Uint8Array {
    return this.db.exportDatabaseBytes();
  }

  async importDatabaseBytes(bytes: Uint8Array): Promise<void> {
    await this.db.importDatabaseBytes(bytes);
    this.depth = 0;
    await this.persist();
  }
}
