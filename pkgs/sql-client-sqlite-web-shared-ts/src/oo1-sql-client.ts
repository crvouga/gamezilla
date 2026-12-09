import type {
  PreparedStatement,
  RunResult,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql, Value } from '@pkgs/sql-root-shared-ts/sql';
import type sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import type { BindableValue } from '@sqlite.org/sqlite-wasm';
import type { SqliteWorkerDatabase } from './sqlite-worker-host';

export type Sqlite3Static = Awaited<ReturnType<typeof sqlite3InitModule>>;
export type WasmDatabase = InstanceType<Sqlite3Static['oo1']['DB']>;

const MAX_QUERY_ROWS = 10_000_000;
const MAX_CACHED_STATEMENTS = 256;
const CACHEABLE_SQL_RE = /^\s*(?:SELECT|INSERT|UPDATE|DELETE|WITH)\b/i;
const SCHEMA_INVALIDATING_SQL_RE =
  /^\s*(?:CREATE|DROP|ALTER|ATTACH|DETACH|VACUUM|REINDEX)\b/i;

type PreparedWasmStatement = ReturnType<WasmDatabase['prepare']>;

export function openMemoryDb(
  sqlite3: Sqlite3Static,
  bytes?: Uint8Array
): WasmDatabase {
  const db = new sqlite3.oo1.DB(':memory:', 'c');
  if (bytes !== undefined && bytes.byteLength > 0) {
    const p = sqlite3.wasm.allocFromTypedArray(bytes);
    const flags =
      sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE |
      sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE;
    const rc = sqlite3.capi.sqlite3_deserialize(
      db,
      'main',
      p,
      bytes.byteLength,
      bytes.byteLength,
      flags
    );
    sqlite3.oo1.DB.checkRc(db, rc);
  }
  return db;
}

function isBindableValue(value: unknown): value is BindableValue {
  return (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    value instanceof Uint8Array
  );
}

function toBindable(value: Value): BindableValue {
  if (isBindableValue(value)) return value;
  throw new Error(`Unsupported bind() argument type: ${typeof value}`);
}

function bindingsFor(values: readonly Value[]): BindableValue[] | undefined {
  return values.length === 0 ? undefined : values.map(toBindable);
}

function bindValues(
  stmt: ReturnType<WasmDatabase['prepare']>,
  values: readonly Value[]
): void {
  const bindings = bindingsFor(values);
  if (bindings !== undefined) stmt.bind(bindings);
}

function collectRows(stmt: ReturnType<WasmDatabase['prepare']>): unknown[] {
  const rows: unknown[] = [];
  for (let index = 0; index < MAX_QUERY_ROWS; index++) {
    if (!stmt.step()) return rows;
    rows.push(stmt.get({}));
  }
  if (stmt.step()) {
    throw new Error(`SQLite query returned more than ${MAX_QUERY_ROWS} rows`);
  }
  return rows;
}

function isRowObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isRowList<T extends Record<string, unknown>>(
  rows: readonly unknown[]
): rows is T[] {
  return rows.every(isRowObject);
}

function parseRowList<T extends Record<string, unknown>>(rows: unknown[]): T[] {
  if (!isRowList<T>(rows)) {
    throw new Error('SQLite query returned a value that is not a row');
  }
  return rows;
}

export type Oo1SqlClientArgs = {
  readonly sqlite3: Sqlite3Static;
  readonly db: WasmDatabase;
  readonly reopenFromBytes: (bytes: Uint8Array) => Promise<WasmDatabase>;
  readonly onDisconnect?: () => void;
};

export class Oo1SqlClient implements SqliteWorkerDatabase {
  private readonly onDisconnect: (() => void) | undefined;
  private db: WasmDatabase;
  private readonly sqlite3: Sqlite3Static;
  private readonly reopenFromBytes: (
    bytes: Uint8Array
  ) => Promise<WasmDatabase>;
  private readonly statementCache = new Map<string, PreparedWasmStatement>();

  constructor(args: Oo1SqlClientArgs) {
    this.sqlite3 = args.sqlite3;
    this.db = args.db;
    this.reopenFromBytes = args.reopenFromBytes;
    this.onDisconnect = args.onDisconnect;
  }

  private finalizeQuietly(stmt: PreparedWasmStatement): void {
    try {
      stmt.finalize();
    } catch {
      return;
    }
  }

  private clearStatementCache(): void {
    for (const stmt of this.statementCache.values()) {
      this.finalizeQuietly(stmt);
    }
    this.statementCache.clear();
  }

  private acquireStatement(sql: string): PreparedWasmStatement {
    const cached = this.statementCache.get(sql);
    if (cached !== undefined) {
      this.statementCache.delete(sql);
      this.statementCache.set(sql, cached);
      return cached;
    }
    const stmt = this.db.prepare(sql);
    if (this.statementCache.size >= MAX_CACHED_STATEMENTS) {
      const oldest = this.statementCache.keys().next().value;
      if (oldest !== undefined) {
        const evicted = this.statementCache.get(oldest);
        this.statementCache.delete(oldest);
        if (evicted !== undefined) this.finalizeQuietly(evicted);
      }
    }
    this.statementCache.set(sql, stmt);
    return stmt;
  }

  private releaseStatement(
    sql: string,
    stmt: PreparedWasmStatement,
    failed: boolean
  ): void {
    if (failed) {
      if (this.statementCache.get(sql) === stmt) {
        this.statementCache.delete(sql);
      }
      this.finalizeQuietly(stmt);
      return;
    }
    try {
      stmt.reset(true);
    } catch {
      if (this.statementCache.get(sql) === stmt) {
        this.statementCache.delete(sql);
      }
      this.finalizeQuietly(stmt);
    }
  }

  private withStatement<T>(
    sql: string,
    run: (stmt: PreparedWasmStatement) => T
  ): T {
    if (CACHEABLE_SQL_RE.test(sql)) {
      const stmt = this.acquireStatement(sql);
      let failed = false;
      try {
        return run(stmt);
      } catch (error: unknown) {
        failed = true;
        throw error;
      } finally {
        this.releaseStatement(sql, stmt, failed);
      }
    }
    if (SCHEMA_INVALIDATING_SQL_RE.test(sql)) {
      this.clearStatementCache();
    }
    const stmt = this.db.prepare(sql);
    try {
      return run(stmt);
    } finally {
      stmt.finalize();
    }
  }

  connect(): Promise<void> {
    this.db.exec('SELECT 1');
    return Promise.resolve();
  }

  disconnect(): Promise<void> {
    this.clearStatementCache();
    if (this.db.isOpen()) this.db.close();
    this.onDisconnect?.();
    return Promise.resolve();
  }

  exportDatabaseBytes(): Uint8Array {
    return this.sqlite3.capi.sqlite3_js_db_export(this.db);
  }

  async importDatabaseBytes(bytes: Uint8Array): Promise<void> {
    this.clearStatementCache();
    if (this.db.isOpen()) this.db.close();
    this.db = await this.reopenFromBytes(bytes);
  }

  private runResult(): RunResult {
    return {
      changes: Number(this.db.changes()),
      lastInsertRowid: Number(
        this.sqlite3.capi.sqlite3_last_insert_rowid(this.db)
      ),
    };
  }

  private queryRows<T extends Record<string, unknown>>(
    sql: string,
    values: readonly Value[]
  ): T[] {
    return this.withStatement(sql, (stmt) => {
      bindValues(stmt, values);
      return parseRowList<T>(collectRows(stmt));
    });
  }

  private runOnce(sql: string, values: readonly Value[]): RunResult {
    return this.withStatement(sql, (stmt) => {
      bindValues(stmt, values);
      stmt.step();
      return this.runResult();
    });
  }

  query<T extends Record<string, unknown>>(query: Sql<T>): Promise<T[]> {
    return Promise.resolve(this.queryRows<T>(query.sql, query.values));
  }

  run(query: Sql<unknown>): Promise<RunResult> {
    return Promise.resolve(this.runOnce(query.sql, query.values));
  }

  prepare<T extends Record<string, unknown>>(
    query: Sql<T>
  ): PreparedStatement<T> {
    return {
      query: (params?: Value[]) =>
        Promise.resolve(this.queryRows<T>(query.sql, params ?? query.values)),
      run: (params?: Value[]) =>
        Promise.resolve(this.runOnce(query.sql, params ?? query.values)),
    };
  }

  async transaction<T>(fn: (tx: SqlClient) => Promise<T>): Promise<T> {
    this.db.exec('BEGIN');
    try {
      const result = await fn(this);
      this.db.exec('COMMIT');
      return result;
    } catch (error: unknown) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}
