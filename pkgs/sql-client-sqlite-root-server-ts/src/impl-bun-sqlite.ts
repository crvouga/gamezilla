import { Database, type SQLQueryBindings } from 'bun:sqlite';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type {
  PreparedStatement,
  RunResult,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { applySqliteConnectionPragmas } from '@pkgs/sql-client-sqlite-root-shared-ts/connection-pragmas';
import { createSerializedSqliteClient } from '@pkgs/sql-client-sqlite-root-shared-ts/serialized-sqlite-client';
import type { Sql, Value } from '@pkgs/sql-root-shared-ts/sql';

function toBunBinding(value: Value): SQLQueryBindings {
  if (value === undefined || value === null) return null;
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    value instanceof Uint8Array
  ) {
    return value;
  }
  return assert.fail('SQLite binding must be a scalar or bytes', {
    valueType: typeof value,
  });
}

function toBunBindings(values: readonly Value[]): SQLQueryBindings[] {
  return values.map(toBunBinding);
}

export class SqlClientImplBunSqlite implements SqlClient {
  private readonly connection: SqlClient = {
    connect: () => this.connect(),
    disconnect: () => this.disconnect(),
    query: (query) => this.queryInConnection(query),
    run: (query) => this.runInConnection(query),
    prepare: (query) => this.prepareInConnection(query),
    transaction: (fn) => this.execTransaction(fn),
  };
  private readonly serialized = createSerializedSqliteClient(this.connection);
  query = this.serialized.query;
  run = this.serialized.run;
  prepare = this.serialized.prepare;
  transaction = this.serialized.transaction;

  constructor(private db: Database) {}

  static open(databasePath: string): SqlClientImplBunSqlite {
    const db = new Database(databasePath);
    return new SqlClientImplBunSqlite(db);
  }

  static openMemory(): SqlClientImplBunSqlite {
    return new SqlClientImplBunSqlite(new Database(':memory:'));
  }

  static openFromBytes(bytes: Uint8Array): SqlClientImplBunSqlite {
    return new SqlClientImplBunSqlite(Database.deserialize(bytes));
  }

  serializeBytes(): Uint8Array {
    return new Uint8Array(this.db.serialize());
  }

  importBytes(bytes: Uint8Array): void {
    this.closeAfterStatementsFinish();
    this.db = Database.deserialize(bytes);
  }

  private closeAfterStatementsFinish(): void {
    this.db.close(false);
  }

  async connect(): Promise<void> {
    try {
      this.db.query('SELECT 1').get();
      await applySqliteConnectionPragmas(this);
    } catch (err) {
      assert.ok(false, 'Database connection failed', { error: err });
    }
  }

  disconnect(): Promise<void> {
    try {
      this.closeAfterStatementsFinish();
      return Promise.resolve();
    } catch (err) {
      assert.ok(false, 'Database disconnection failed', { error: err });
    }
  }

  private queryInConnection<T extends Record<string, unknown>>(
    query: Sql<T>
  ): Promise<T[]> {
    const rows = this.db
      .query<T, SQLQueryBindings[]>(query.sql)
      .all(...toBunBindings(query.values));
    return Promise.resolve(rows);
  }

  private async runInConnection(query: Sql<unknown>): Promise<RunResult> {
    const result = this.db
      .query<unknown, SQLQueryBindings[]>(query.sql)
      .run(...toBunBindings(query.values));
    return {
      changes: result.changes,
      lastInsertRowid: Number(result.lastInsertRowid),
    };
  }

  private prepareInConnection<T extends Record<string, unknown>>(
    query: Sql<T>
  ): PreparedStatement<T> {
    const stmt = this.db.query<T, SQLQueryBindings[]>(query.sql);
    return {
      query: (params?: Value[]) => {
        return Promise.resolve(stmt.all(...toBunBindings(params ?? [])));
      },
      run: (params?: Value[]) => {
        const result = stmt.run(...toBunBindings(params ?? []));
        return Promise.resolve({
          changes: result.changes,
          lastInsertRowid: Number(result.lastInsertRowid),
        });
      },
    };
  }

  private async execTransaction<T>(
    fn: (tx: SqlClient) => Promise<T>
  ): Promise<T> {
    this.db.run('BEGIN');
    try {
      const result = await fn(this.connection);
      this.db.run('COMMIT');
      return result;
    } catch (e) {
      this.db.run('ROLLBACK');
      throw e;
    }
  }
}
