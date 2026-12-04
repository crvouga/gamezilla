import { Database, Snapshot } from '@crvouga/mockingbird-service-sqlite';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type {
  PreparedStatement,
  RunResult,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { createStatementCache } from '@pkgs/sql-client-root-shared-ts/statement-cache';
import type { Sql, Value } from '@pkgs/sql-root-shared-ts/sql';
import { applySqliteConnectionPragmas } from './connection-pragmas';
import { createSerializedSqliteClient } from './serialized-sqlite-client';
import { createTransactionChain } from './transaction-chain';

const SQLM_MAGIC0 = 0x53;
const SQLM_MAGIC1 = 0x51;
const SQLM_MAGIC2 = 0x4c;
const SQLM_MAGIC3 = 0x4d;

const SNAPSHOT_KIND = 'mockingbird-sqlite';

const mockingbirdStatement = createStatementCache(
  (db: Database, text: string) => db.prepare(text)
);

type MockingbirdSqliteBind =
  | string
  | number
  | boolean
  | bigint
  | null
  | Uint8Array
  | ArrayBuffer;

export type MockingbirdSqliteOpenOptions = {
  readonly now?: () => Date;
  readonly seed?: number;
};

function isMockingbirdSqliteBind(
  value: unknown
): value is MockingbirdSqliteBind {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint' ||
    value instanceof Uint8Array ||
    value instanceof ArrayBuffer
  );
}

function toBind(value: Value): MockingbirdSqliteBind {
  if (value === undefined) return null;
  if (isMockingbirdSqliteBind(value)) return value;
  throw new Error(
    `SqlClientImplMockingbirdSqlite: unsupported bind value: ${typeof value}`
  );
}

function toBinds(values: readonly Value[]): MockingbirdSqliteBind[] {
  return values.map(toBind);
}

function toRunResult(result: {
  changes: number;
  lastInsertRowid: number | bigint;
}): RunResult {
  return {
    changes: result.changes,
    lastInsertRowid: Number(result.lastInsertRowid),
  };
}

function hasSqlmMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === SQLM_MAGIC0 &&
    bytes[1] === SQLM_MAGIC1 &&
    bytes[2] === SQLM_MAGIC2 &&
    bytes[3] === SQLM_MAGIC3
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(present(bytes[i], 'bytes[i]'));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function readUserVersion(db: Database): number {
  const rows = db.query<{ user_version: number }>('PRAGMA user_version');
  return rows[0]?.user_version ?? 0;
}

function adaptSql(sqlText: string): string {
  return sqlText
    .replace(/\bIS\s+NOT\s+TRUE\b/gi, '!= 1')
    .replace(/\bIS\s+NOT\s+FALSE\b/gi, '!= 0')
    .replace(/\bIS\s+TRUE\b/gi, '= 1')
    .replace(/\bIS\s+FALSE\b/gi, '= 0');
}

function patchTableInfoRows<T extends Record<string, unknown>>(
  sqlText: string,
  rows: T[]
): T[] {
  if (!/^\s*PRAGMA\s+table_info\b/i.test(sqlText)) return rows;
  return rows.map((row) => {
    const pk = row['pk'];
    if (typeof pk === 'number' && pk > 0) {
      return { ...row, notnull: 1 };
    }
    return row;
  });
}

type SnapshotPayloadFields = {
  v?: unknown;
  kind?: unknown;
  userVersion?: unknown;
  sqlmB64?: unknown;
};

function isSnapshotPayloadFields(
  value: unknown
): value is SnapshotPayloadFields {
  return typeof value === 'object' && value !== null;
}

function parseSnapshotJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error(
      'SqlClientImplMockingbirdSqlite.importDatabaseBytes: expected JSON mockingbird-sqlite snapshot'
    );
  }
}

function parseSnapshotPayload(bytes: Uint8Array): {
  userVersion: number;
  sqlm: Uint8Array;
} {
  const parsed = parseSnapshotJson(bytes);
  if (!isSnapshotPayloadFields(parsed)) {
    throw new Error(
      'SqlClientImplMockingbirdSqlite.importDatabaseBytes: unsupported snapshot format'
    );
  }
  const payload = parsed;
  if (
    payload.v !== 1 ||
    payload.kind !== SNAPSHOT_KIND ||
    typeof payload.userVersion !== 'number' ||
    !Number.isInteger(payload.userVersion) ||
    typeof payload.sqlmB64 !== 'string'
  ) {
    throw new Error(
      'SqlClientImplMockingbirdSqlite.importDatabaseBytes: unsupported snapshot format'
    );
  }
  const sqlm = base64ToBytes(payload.sqlmB64);
  assert.ok(
    hasSqlmMagic(sqlm),
    'SqlClientImplMockingbirdSqlite.importDatabaseBytes: missing SQLM magic'
  );
  return { userVersion: payload.userVersion, sqlm };
}

function applyImportedMockingbirdSqlitePragmas(
  db: Database,
  userVersion: number
): void {
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA journal_mode = MEMORY');
  db.exec('PRAGMA temp_store = MEMORY');
  db.prepare('PRAGMA user_version = ?').run(userVersion);
}

export class SqlClientImplMockingbirdSqlite implements SqlClient {
  private db: Database | null;
  private readonly openOptions: MockingbirdSqliteOpenOptions | undefined;
  private readonly enqueue = createTransactionChain();
  private readonly connection: SqlClient = {
    connect: () => this.connectInConnection(),
    disconnect: () => this.closeConnection(),
    query: (query) => this.queryInConnection(query),
    run: (query) => this.runInConnection(query),
    prepare: (query) => this.prepareInConnection(query),
    transaction: (fn) => this.execTransaction(fn),
  };
  private readonly serialized = createSerializedSqliteClient(
    this.connection,
    this.enqueue
  );
  connect = () => this.enqueue(this.connection.connect);
  disconnect = () => this.enqueue(this.connection.disconnect);
  query = this.serialized.query;
  run = this.serialized.run;
  prepare = this.serialized.prepare;
  transaction = this.serialized.transaction;

  private constructor(
    db: Database,
    openOptions?: MockingbirdSqliteOpenOptions
  ) {
    this.db = db;
    this.openOptions = openOptions;
  }

  static open(
    options?: MockingbirdSqliteOpenOptions
  ): SqlClientImplMockingbirdSqlite {
    return new SqlClientImplMockingbirdSqlite(new Database(options), options);
  }

  private requireDb(): Database {
    if (this.db === null) {
      throw new Error('SqlClientImplMockingbirdSqlite: database is closed');
    }
    return this.db;
  }

  private async connectInConnection(): Promise<void> {
    this.requireDb().query('SELECT 1');
    await applySqliteConnectionPragmas(this.connection);
  }

  private async closeConnection(): Promise<void> {
    try {
      this.db?.close();
    } finally {
      this.db = null;
    }
  }

  exportDatabaseBytes(): Uint8Array {
    const db = this.requireDb();
    const payload = {
      v: 1 as const,
      kind: SNAPSHOT_KIND,
      userVersion: readUserVersion(db),
      sqlmB64: bytesToBase64(db.snapshot().encode()),
    };
    return new TextEncoder().encode(JSON.stringify(payload));
  }

  importDatabaseBytes(bytes: Uint8Array): void {
    const { userVersion, sqlm } = parseSnapshotPayload(bytes);
    const next = Snapshot.decode(sqlm).open(this.openOptions);
    const prev = this.requireDb();
    this.db = next;
    prev.close();
    applyImportedMockingbirdSqlitePragmas(next, userVersion);
  }

  private queryInConnection<T extends Record<string, unknown>>(
    query: Sql<T>
  ): Promise<T[]> {
    const sqlText = adaptSql(query.sql);
    const rows = mockingbirdStatement(this.requireDb(), sqlText).all<T>(
      ...toBinds(query.values)
    );
    return Promise.resolve(patchTableInfoRows(sqlText, rows));
  }

  private runInConnection(query: Sql<unknown>): Promise<RunResult> {
    const result = mockingbirdStatement(
      this.requireDb(),
      adaptSql(query.sql)
    ).run(...toBinds(query.values));
    return Promise.resolve(toRunResult(result));
  }

  private prepareInConnection<T extends Record<string, unknown>>(
    query: Sql<T>
  ): PreparedStatement<T> {
    const sqlText = adaptSql(query.sql);
    const stmt = mockingbirdStatement(this.requireDb(), sqlText);
    return {
      query: (params?: Value[]) => {
        const rows = stmt.all<T>(...toBinds(params ?? []));
        return Promise.resolve(patchTableInfoRows(sqlText, rows));
      },
      run: (params?: Value[]) => {
        return Promise.resolve(toRunResult(stmt.run(...toBinds(params ?? []))));
      },
    };
  }

  private async execTransaction<T>(
    fn: (tx: SqlClient) => Promise<T>
  ): Promise<T> {
    const db = this.requireDb();
    db.exec('BEGIN');
    try {
      const result = await fn(this.connection);
      db.exec('COMMIT');
      return result;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
}
