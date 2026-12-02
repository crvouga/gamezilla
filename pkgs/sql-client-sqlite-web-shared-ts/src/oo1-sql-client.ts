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

// A query that returns more rows than this fails instead of being cut short.
const MAX_QUERY_ROWS = 10_000_000;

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

// Rejects what the wasm binder rejects, with the binder's own message.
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

  constructor(args: Oo1SqlClientArgs) {
    this.sqlite3 = args.sqlite3;
    this.db = args.db;
    this.reopenFromBytes = args.reopenFromBytes;
    this.onDisconnect = args.onDisconnect;
  }

  connect(): Promise<void> {
    this.db.exec('SELECT 1');
    return Promise.resolve();
  }

  disconnect(): Promise<void> {
    if (this.db.isOpen()) this.db.close();
    this.onDisconnect?.();
    return Promise.resolve();
  }

  exportDatabaseBytes(): Uint8Array {
    return this.sqlite3.capi.sqlite3_js_db_export(this.db);
  }

  async importDatabaseBytes(bytes: Uint8Array): Promise<void> {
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
    const stmt = this.db.prepare(sql);
    try {
      bindValues(stmt, values);
      return parseRowList<T>(collectRows(stmt));
    } finally {
      stmt.finalize();
    }
  }

  private runOnce(sql: string, values: readonly Value[]): RunResult {
    const stmt = this.db.prepare(sql);
    try {
      bindValues(stmt, values);
      stmt.step();
      return this.runResult();
    } finally {
      stmt.finalize();
    }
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
