import { Database, Snapshot } from '@crvouga/mockingbird-service-postgres';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { installMockingbirdPostgresSqliteCompat } from '@pkgs/postgres-sqlite-compat-shared-ts/install-mockingbird-postgres';
import {
  postgresTransactionClause,
  readLastInsertRowid,
} from '@pkgs/sql-client-postgres-shared-ts/impl-pg-shared';
import {
  encodeMockingbirdPostgresSnapshotEnvelope,
  parseMockingbirdPostgresSnapshotEnvelope,
} from '@pkgs/sql-client-postgres-shared-ts/mockingbird-postgres-snapshot';
import { normalizePgInt8Rows } from '@pkgs/sql-client-postgres-shared-ts/normalize-pg-int8';
import type {
  Pool,
  PoolClient,
} from '@pkgs/sql-client-postgres-shared-ts/pg-types';
import { repairMockingbirdPostgresPgmmBigintSlots } from '@pkgs/sql-client-postgres-shared-ts/repair-pgmm-bigint-slots';
import type {
  PostgresSqlClient,
  PreparedStatement,
  RunResult,
  SqlClient,
  SqlTransactionMode,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { questionMarkParamsToDollarParams } from '@pkgs/sql-client-root-shared-ts/positional-params';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import {
  createPostgresDbScope,
  quotePgIdent,
} from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { createStatementCache } from '@pkgs/sql-client-root-shared-ts/statement-cache';
import type { Sql, Value } from '@pkgs/sql-root-shared-ts/sql';
import { mockingbirdSession } from './mockingbird-session';
import {
  completeQuery,
  connectPoolAsync,
  type PinnedQuery,
  type QueryCallback,
} from './pool-adapter';

const mockingbirdStatement = createStatementCache(
  (db: Database, text: string) => db.prepare(text)
);

type MockingbirdPostgresBind =
  | string
  | number
  | boolean
  | bigint
  | null
  | Uint8Array
  | Date;

type Row = Record<string, unknown>;

type ExecResult<T extends Row> = {
  rows: T[];
  rowCount: number;
};

export type MockingbirdPostgresOpenOptions = {
  readonly now?: () => Date;
  readonly seed?: number | bigint;
  readonly dbScope?: PostgresDbScope;
  readonly installSqliteCompat?: boolean;
};

export type MockingbirdPostgresSqlClientBundle = {
  readonly db: Database;
  readonly sqlClient: SqlClientImplMockingbirdPostgres;
  readonly pool: Pool;
};

const RELPERSISTENCE_NOOP_SQL = "SELECT 'u' AS relpersistence";

function toBinds(values: readonly unknown[]): MockingbirdPostgresBind[] {
  return values.map((v) => {
    if (v === undefined) return null;
    if (
      typeof v === 'string' ||
      typeof v === 'number' ||
      typeof v === 'boolean' ||
      typeof v === 'bigint' ||
      v === null ||
      v instanceof Uint8Array ||
      v instanceof Date
    ) {
      return v;
    }
    return JSON.stringify(v);
  });
}

function emptyResult<T extends Row>(): ExecResult<T> {
  return { rows: [], rowCount: 0 };
}

function execOnDb<T extends Row = Row>(
  db: Database,
  sqlText: string,
  params?: readonly unknown[]
): ExecResult<T> {
  const [text, vals] = questionMarkParamsToDollarParams(sqlText, params);
  const trimmed = text.trim();
  if (/^DO\s+\$\$/i.test(trimmed)) {
    return execDoBlock<T>(db, trimmed);
  }
  const noop = tryMockingbirdPostgresNoop<T>(trimmed, db, vals);
  if (noop !== null) return noop;
  const isSelect =
    /^\s*(select|with|show|values)\b/i.test(trimmed) ||
    /\breturning\b/i.test(trimmed);
  if (isSelect) {
    const rows = mockingbirdStatement(db, text).all<T>(...toBinds(vals));
    return { rows: normalizePgInt8Rows(rows), rowCount: rows.length };
  }
  if (vals.length === 0 && /;\s*\S/.test(trimmed)) {
    db.exec(text);
    return { rows: [], rowCount: db.changes };
  }
  const result = mockingbirdStatement(db, text).run(...toBinds(vals));
  return { rows: [], rowCount: result.rowCount };
}

function tryMockingbirdPostgresNoop<T extends Row>(
  trimmed: string,
  db: Database,
  vals: readonly unknown[]
): ExecResult<T> | null {
  if (/\bSET\s+STORAGE\b/i.test(trimmed)) return emptyResult<T>();
  if (/ALTER\s+TABLE\s+\S+\s+SET\s*\(/i.test(trimmed)) return emptyResult<T>();
  if (/ALTER\s+TABLE\s+\S+\s+SET\s+(UN)?LOGGED\b/i.test(trimmed)) {
    return emptyResult<T>();
  }
  if (/\brelpersistence\b/i.test(trimmed) && /\bpg_class\b/i.test(trimmed)) {
    return {
      rows: mockingbirdStatement(db, RELPERSISTENCE_NOOP_SQL).all<T>(),
      rowCount: 1,
    };
  }
  if (/\bUNLOGGED\b/i.test(trimmed) && /^\s*CREATE\s+TABLE\b/i.test(trimmed)) {
    const simplified = trimmed.replace(/\bUNLOGGED\b/gi, '');
    db.prepare(simplified).run(...toBinds(vals));
    return { rows: [], rowCount: db.changes };
  }
  return null;
}

function execDoBlock<T extends Row>(
  db: Database,
  doSql: string
): ExecResult<T> {
  if (
    /DROP DEFAULT/i.test(doSql) &&
    /information_schema\.columns/i.test(doSql) &&
    /created_at/i.test(doSql)
  ) {
    return execDropDefaultDo<T>(db);
  }
  if (
    /DROP NOT NULL/i.test(doSql) &&
    /information_schema\.columns/i.test(doSql)
  ) {
    return execDropNotNullDo<T>(db, doSql);
  }
  throw new Error(
    `SqlClientImplMockingbirdPostgres: unsupported DO $$ block (PL/pgSQL). Rewrite as plain SQL or expand in the adapter.\n${doSql.slice(0, 200)}`
  );
}

function execDropDefaultDo<T extends Row>(db: Database): ExecResult<T> {
  const rows = db.query<{ table_name: string; column_name: string }>(`
    SELECT c.table_name, c.column_name
    FROM information_schema.columns c
    WHERE c.table_schema = current_schema()
      AND c.column_name IN ('id', 'created_at', 'updated_at')
      AND c.column_default IS NOT NULL
  `);
  let changes = 0;
  for (const row of rows) {
    db.exec(
      `ALTER TABLE ${quotePgIdent(row.table_name)} ALTER COLUMN ${quotePgIdent(
        row.column_name
      )} DROP DEFAULT`
    );
    changes += 1;
  }
  return { rows: [], rowCount: changes };
}

function execDropNotNullDo<T extends Row>(
  db: Database,
  doSql: string
): ExecResult<T> {
  const tableMatch = /c\.table_name = '([a-z0-9_]+)'/.exec(doSql);
  if (tableMatch === null) {
    throw new Error(
      `SqlClientImplMockingbirdPostgres: DROP NOT NULL DO missing table_name\n${doSql.slice(0, 200)}`
    );
  }
  const table = present(tableMatch[1], 'tableMatch[1]');
  const rows = db.query<{ column_name: string }>(`
    SELECT c.column_name
    FROM information_schema.columns c
    WHERE c.table_schema = current_schema()
      AND c.table_name = '${table}'
      AND c.is_nullable = 'NO'
      AND c.column_name <> 'id'
  `);
  let changes = 0;
  for (const row of rows) {
    db.exec(
      `ALTER TABLE ${quotePgIdent(table)} ALTER COLUMN ${quotePgIdent(
        row.column_name
      )} DROP NOT NULL`
    );
    changes += 1;
  }
  return { rows: [], rowCount: changes };
}

function queryOutsideTransaction<T extends Row>(
  db: Database,
  sqlText: string,
  params?: readonly unknown[]
): Promise<T[]> {
  return Promise.resolve(
    mockingbirdSession(db).statement(
      () => execOnDb<T>(db, sqlText, params).rows
    )
  );
}

function runOutsideTransaction(
  db: Database,
  sqlText: string,
  params?: readonly unknown[]
): Promise<RunResult> {
  return Promise.resolve(
    mockingbirdSession(db).statement(() => {
      const { rows, rowCount } = execOnDb(db, sqlText, params);
      return {
        changes: rowCount || db.changes,
        lastInsertRowid: readLastInsertRowid(rows),
      };
    })
  );
}

function rollbackAfterFailure(db: Database, failure: unknown): never {
  try {
    db.exec('ROLLBACK');
  } catch (rollbackError: unknown) {
    throw new AggregateError(
      [failure, rollbackError],
      'Transaction failed and its rollback also failed'
    );
  }
  throw failure;
}

function createSessionClient(db: Database): SqlClient {
  const client: SqlClient = {
    connect: async () => undefined,
    disconnect: async () => undefined,
    query: async <T extends Row>(query: Sql<T>): Promise<T[]> => {
      const { rows } = execOnDb<T>(db, query.sql, query.values);
      return rows;
    },
    run: async (query: Sql<unknown>): Promise<RunResult> => {
      const { rows, rowCount } = execOnDb(db, query.sql, query.values);
      return {
        changes: rowCount || db.changes,
        lastInsertRowid: readLastInsertRowid(rows),
      };
    },
    prepare: <T extends Row>(query: Sql<T>): PreparedStatement<T> => {
      const statementSql = query.sql;
      return {
        query: async (params?: Value[]) => {
          const { rows } = execOnDb<T>(db, statementSql, params);
          return rows;
        },
        run: async (params?: Value[]) => {
          const { rows, rowCount } = execOnDb(db, statementSql, params);
          return {
            changes: rowCount || db.changes,
            lastInsertRowid: readLastInsertRowid(rows),
          };
        },
      };
    },
    transaction: async <T>(fn: (tx: SqlClient) => Promise<T>): Promise<T> =>
      fn(client),
  };
  return client;
}

export function adaptMockingbirdPostgresAsPool(getDb: () => Database): Pool {
  const runQuery: PinnedQuery = (text, values) => {
    try {
      const { rows, rowCount } = execOnDb(getDb(), text, values ?? []);
      return Promise.resolve({ rows, rowCount });
    } catch (err) {
      return Promise.reject(err);
    }
  };

  const checkoutClient = async (): Promise<PoolClient> => {
    const db = getDb();
    const release = await mockingbirdSession(db).acquire();
    return {
      query: (text: string, values?: unknown[]) => runQuery(text, values),
      release,
    };
  };

  let ended = false;
  const adapter = {
    connect: connectPoolAsync(checkoutClient),
    query: (text: string, values?: unknown[], callback?: QueryCallback) => {
      const run = mockingbirdSession(getDb()).run(() => runQuery(text, values));
      return completeQuery(run, callback);
    },
    end: async () => {
      ended = true;
    },
    on: () => adapter,
    totalCount: 1,
    idleCount: ended ? 0 : 1,
    waitingCount: 0,
  };
  return adapter;
}

function mockingbirdPostgresEngineOptions(
  options?: MockingbirdPostgresOpenOptions
) {
  return {
    seed: options?.seed ?? 1,
    ...(options?.now !== undefined ? { now: options.now } : {}),
  };
}

export class SqlClientImplMockingbirdPostgres implements PostgresSqlClient {
  private db: Database | null;

  private constructor(
    db: Database,
    readonly dbScope: PostgresDbScope,
    private readonly openOptions: MockingbirdPostgresOpenOptions | undefined
  ) {
    this.db = db;
  }

  static open(
    options?: MockingbirdPostgresOpenOptions
  ): SqlClientImplMockingbirdPostgres {
    const dbScope = options?.dbScope ?? createPostgresDbScope('public');
    const db = new Database(mockingbirdPostgresEngineOptions(options));
    if (options?.installSqliteCompat !== false) {
      installMockingbirdPostgresSqliteCompat({ db });
    }
    return new SqlClientImplMockingbirdPostgres(db, dbScope, options);
  }

  private requireDb(): Database {
    assert.ok(
      this.db != null,
      'SqlClientImplMockingbirdPostgres: database is closed'
    );
    return this.db;
  }

  get rawDb(): Database {
    return this.requireDb();
  }

  async connect(): Promise<void> {
    try {
      this.requireDb().query('SELECT 1');
      if (this.dbScope.schema !== 'public') {
        this.requireDb().exec(
          `SET search_path TO ${quotePgIdent(this.dbScope.schema)}`
        );
      }
    } catch (err) {
      assert.ok(false, 'Database connection failed', { error: err });
    }
  }

  disconnect(): Promise<void> {
    if (this.db == null) return Promise.resolve();
    try {
      this.db.close();
      return Promise.resolve();
    } catch (err) {
      assert.ok(false, 'Database disconnection failed', { error: err });
    } finally {
      this.db = null;
    }
  }

  exportDatabaseBytes(): Uint8Array {
    return encodeMockingbirdPostgresSnapshotEnvelope(
      this.requireDb().snapshot().encode()
    );
  }

  importDatabaseBytes(bytes: Uint8Array): void {
    const pgmm = parseMockingbirdPostgresSnapshotEnvelope(bytes);
    const next = Snapshot.decode(pgmm).open(
      mockingbirdPostgresEngineOptions(this.openOptions)
    );
    repairMockingbirdPostgresPgmmBigintSlots(next);
    const prev = this.requireDb();
    this.db = next;
    prev.close();
    if (this.dbScope.schema !== 'public') {
      next.exec(`SET search_path TO ${quotePgIdent(this.dbScope.schema)}`);
    }
  }

  query<T extends Row>(query: Sql<T>): Promise<T[]> {
    return queryOutsideTransaction<T>(
      this.requireDb(),
      query.sql,
      query.values
    );
  }

  run(query: Sql<unknown>): Promise<RunResult> {
    return runOutsideTransaction(this.requireDb(), query.sql, query.values);
  }

  prepare<T extends Row>(query: Sql<T>): PreparedStatement<T> {
    const statementSql = query.sql;
    const db = this.requireDb();
    return {
      query: (params?: Value[]) =>
        queryOutsideTransaction<T>(db, statementSql, params),
      run: (params?: Value[]) =>
        runOutsideTransaction(db, statementSql, params),
    };
  }

  async transaction<T>(
    fn: (tx: SqlClient) => Promise<T>,
    mode?: SqlTransactionMode
  ): Promise<T> {
    return mockingbirdSession(this.requireDb()).run(() =>
      this.executeTransaction(fn, mode)
    );
  }

  private async executeTransaction<T>(
    fn: (tx: SqlClient) => Promise<T>,
    mode: SqlTransactionMode | undefined
  ): Promise<T> {
    const db = this.requireDb();
    db.exec(`BEGIN ${postgresTransactionClause(mode)}`);
    try {
      const result = await fn(createSessionClient(db));
      db.exec('COMMIT');
      return result;
    } catch (e) {
      rollbackAfterFailure(db, e);
    }
  }
}

export function createMockingbirdPostgresSqlClient(
  options?: MockingbirdPostgresOpenOptions
): MockingbirdPostgresSqlClientBundle {
  const sqlClient = SqlClientImplMockingbirdPostgres.open(options);
  const pool = adaptMockingbirdPostgresAsPool(() => sqlClient.rawDb);
  return { db: sqlClient.rawDb, sqlClient, pool };
}
