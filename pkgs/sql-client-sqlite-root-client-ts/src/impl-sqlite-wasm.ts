// @io-wall-ok dynamic
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type {
  PreparedStatement,
  RunResult,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { applySqliteConnectionPragmas } from '@pkgs/sql-client-sqlite-root-shared-ts/connection-pragmas';
import type { Sql, Value } from '@pkgs/sql-root-shared-ts/sql';
import type sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import type { BindableValue } from '@sqlite.org/sqlite-wasm';

type Sqlite3Static = Awaited<ReturnType<typeof sqlite3InitModule>>;
type WasmDatabase = InstanceType<Sqlite3Static['oo1']['DB']>;
type WasmStatement = ReturnType<WasmDatabase['prepare']>;
type Sqlite3InitModule = typeof sqlite3InitModule;

// A query that returns more rows than this fails instead of being cut short.
const MAX_QUERY_ROWS = 10_000_000;

// Runs `make` on first call and returns the same result from then on.
function once<T>(make: () => T): () => T {
  let cached: { readonly value: T } | undefined;
  return () => {
    if (cached === undefined) cached = { value: make() };
    return cached.value;
  };
}

function isBrowserPlayground(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof Bun === 'undefined'
  );
}

function isSqlite3InitModule(value: unknown): value is Sqlite3InitModule {
  return typeof value === 'function';
}

function defaultExportOf(mod: unknown): unknown {
  return typeof mod === 'object' && mod !== null && 'default' in mod
    ? mod.default
    : undefined;
}

function pickSqlite3Init(mod: unknown): Sqlite3InitModule {
  if (isSqlite3InitModule(mod)) return mod;
  const withDefault = defaultExportOf(mod);
  if (isSqlite3InitModule(withDefault)) return withDefault;
  return assert.fail('sqlite-wasm init missing');
}

async function importBrowserSqlite3Init(): Promise<Sqlite3InitModule> {
  const href = new URL('/generated/sqlite-wasm/index.mjs', window.location.href)
    .href;
  const mod: unknown = await import(href);
  return pickSqlite3Init(mod);
}

async function importSqlite3Init(): Promise<Sqlite3InitModule> {
  if (isBrowserPlayground()) return importBrowserSqlite3Init();
  const mod = await import('@sqlite.org/sqlite-wasm');
  return mod.default;
}

const loadSqlite3 = once(() => importSqlite3Init().then((init) => init()));

function openDb(sqlite3: Sqlite3Static, bytes?: Uint8Array): WasmDatabase {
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
    typeof value === 'bigint' ||
    value instanceof Uint8Array ||
    value instanceof Int8Array ||
    value instanceof ArrayBuffer
  );
}

// Rejects what the wasm binder rejects, with the binder's own message.
function toBindable(value: Value): BindableValue {
  if (isBindableValue(value)) return value;
  throw new Error(`Unsupported bind() argument type: ${typeof value}`);
}

function bindValues(stmt: WasmStatement, values: readonly Value[]): void {
  if (values.length === 0) return;
  stmt.bind(values.map(toBindable));
}

function collectRows(stmt: WasmStatement): unknown[] {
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

function isRowList<Row>(rows: readonly unknown[]): rows is Row[] {
  return rows.every(isRowObject);
}

function parseRowList<Row>(rows: unknown[]): Row[] {
  if (!isRowList<Row>(rows)) {
    throw new Error('SQLite query returned a value that is not a row');
  }
  return rows;
}

import { createSerializedSqliteClient } from '@pkgs/sql-client-sqlite-root-shared-ts/serialized-sqlite-client';

export class SqlClientImplSqliteWasm implements SqlClient {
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

  private constructor(
    private readonly sqlite3: Sqlite3Static,
    private db: WasmDatabase
  ) {}

  static async open(bytes?: Uint8Array): Promise<SqlClientImplSqliteWasm> {
    const sqlite3 = await loadSqlite3();
    return new SqlClientImplSqliteWasm(sqlite3, openDb(sqlite3, bytes));
  }

  async connect(): Promise<void> {
    try {
      this.db.exec('SELECT 1');
      await applySqliteConnectionPragmas(this);
    } catch (err) {
      assert.ok(false, 'Database connection failed', { error: err });
    }
  }

  disconnect(): Promise<void> {
    try {
      if (this.db.isOpen()) this.db.close();
      return Promise.resolve();
    } catch (err) {
      assert.ok(false, 'Database disconnection failed', { error: err });
    }
  }

  exportDatabaseBytes(): Uint8Array {
    return this.sqlite3.capi.sqlite3_js_db_export(this.db);
  }

  importDatabaseBytes(bytes: Uint8Array): void {
    if (this.db.isOpen()) this.db.close();
    this.db = openDb(this.sqlite3, bytes);
  }

  private queryInConnection<T extends Record<string, unknown>>(
    query: Sql<T>
  ): Promise<T[]> {
    const stmt = this.db.prepare(query.sql);
    try {
      bindValues(stmt, query.values);
      return Promise.resolve(parseRowList<T>(collectRows(stmt)));
    } finally {
      stmt.finalize();
    }
  }

  private runInConnection(query: Sql<unknown>): Promise<RunResult> {
    const stmt = this.db.prepare(query.sql);
    try {
      bindValues(stmt, query.values);
      stmt.step();
      return Promise.resolve({
        changes: Number(this.db.changes()),
        lastInsertRowid: Number(
          this.sqlite3.capi.sqlite3_last_insert_rowid(this.db)
        ),
      });
    } finally {
      stmt.finalize();
    }
  }

  private prepareInConnection<T extends Record<string, unknown>>(
    query: Sql<T>
  ): PreparedStatement<T> {
    const sqlText = query.sql;
    return {
      query: <R = Record<string, unknown>>(params?: Value[]) => {
        const stmt = this.db.prepare(sqlText);
        try {
          bindValues(stmt, params ?? []);
          return Promise.resolve(parseRowList<R>(collectRows(stmt)));
        } finally {
          stmt.finalize();
        }
      },
      run: (params?: Value[]) => {
        const stmt = this.db.prepare(sqlText);
        try {
          bindValues(stmt, params ?? []);
          stmt.step();
          return Promise.resolve({
            changes: Number(this.db.changes()),
            lastInsertRowid: Number(
              this.sqlite3.capi.sqlite3_last_insert_rowid(this.db)
            ),
          });
        } finally {
          stmt.finalize();
        }
      },
    };
  }

  private async execTransaction<T>(
    fn: (tx: SqlClient) => Promise<T>
  ): Promise<T> {
    this.db.exec('BEGIN');
    try {
      const result = await fn(this.connection);
      this.db.exec('COMMIT');
      return result;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
}
