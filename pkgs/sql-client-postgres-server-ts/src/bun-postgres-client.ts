import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { postgresTransactionClause } from '@pkgs/sql-client-postgres-shared-ts/impl-pg-shared';
import { bigintToJsonSafe } from '@pkgs/sql-client-postgres-shared-ts/normalize-pg-int8';
import { sqlBundledWithSearchPath } from '@pkgs/sql-client-postgres-shared-ts/session-schema';
import type {
  PreparedStatement,
  RunResult,
  SqlClient,
  SqlTransactionMode,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { questionMarkParamsToDollarParams } from '@pkgs/sql-client-root-shared-ts/positional-params';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { quotePgIdent } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import type { Sql, Value } from '@pkgs/sql-root-shared-ts/sql';
import type { SQL } from 'bun';

export type BunSql = InstanceType<typeof SQL>;

export type BunClientOptions = {
  readonly pinSearchPathEachQuery: boolean;
  readonly dbScope: PostgresDbScope;
};

type BunPinnedQueryArgs = {
  readonly sql: BunSql;
  readonly options: BunClientOptions;
  readonly querySql: string;
  readonly params?: readonly unknown[] | undefined;
  readonly mode: 'query' | 'run';
};

async function withBunSearchPathPin<T>(
  args: BunPinnedQueryArgs,
  fn: (conn: BunSql, text: string, vals: unknown[]) => Promise<T>
): Promise<T> {
  const { sql, options, querySql, params, mode } = args;
  const [text, vals] = questionMarkParamsToDollarParams(querySql, params);
  if (!options.pinSearchPathEachQuery) {
    return fn(sql, text, vals);
  }
  if (vals.length === 0 && mode === 'run') {
    return fn(sql, sqlBundledWithSearchPath(options.dbScope, text), vals);
  }
  return sql.begin(async (tx) => {
    await tx.unsafe(
      `SET LOCAL search_path TO ${quotePgIdent(options.dbScope.schema)}`
    );
    return fn(tx, text, vals);
  });
}

async function bunQueryRows<T>(
  conn: BunSql,
  pgSql: string,
  pgParams: unknown[]
): Promise<T[]> {
  const result = await conn.unsafe<T[]>(pgSql, pgParams);
  assert.array(
    result,
    'Postgres query must return array of rows; driver contract violation'
  );
  return result;
}

async function bunRunStatement(
  conn: BunSql,
  pgSql: string,
  pgParams: unknown[]
): Promise<RunResult> {
  const result = await conn.unsafe(pgSql, pgParams);
  const rows = Array.isArray(result) ? result : [];
  return {
    changes: getChanges(result, rows),
    lastInsertRowid: getLastInsertRowid(result, rows),
  };
}

export class BunPostgresSqlClient implements SqlClient {
  constructor(
    private readonly sql: BunSql,
    private readonly options: BunClientOptions
  ) {}

  readonly connect = (): Promise<void> => Promise.resolve();

  readonly disconnect = (): Promise<void> => this.sql.close({ timeout: 5 });

  readonly prepare = <T extends Record<string, unknown>>(
    query: Sql<T>
  ): PreparedStatement<T> => {
    const querySql = query.sql;
    return {
      query: async (params?: Value[]) =>
        withBunSearchPathPin(
          {
            sql: this.sql,
            options: this.options,
            querySql,
            params,
            mode: 'query',
          },
          (conn, text, vals) => bunQueryRows<T>(conn, text, vals)
        ),
      run: async (params?: Value[]) =>
        withBunSearchPathPin(
          {
            sql: this.sql,
            options: this.options,
            querySql,
            params,
            mode: 'run',
          },
          (conn, text, vals) => bunRunStatement(conn, text, vals)
        ),
    };
  };

  readonly query = async <T extends Record<string, unknown>>(
    query: Sql<T>
  ): Promise<T[]> =>
    withBunSearchPathPin(
      {
        sql: this.sql,
        options: this.options,
        querySql: query.sql,
        params: query.values,
        mode: 'query',
      },
      (conn, text, vals) => bunQueryRows<T>(conn, text, vals)
    );

  readonly run = async (query: Sql<unknown>): Promise<RunResult> =>
    withBunSearchPathPin(
      {
        sql: this.sql,
        options: this.options,
        querySql: query.sql,
        params: query.values,
        mode: 'run',
      },
      (conn, text, vals) => bunRunStatement(conn, text, vals)
    );

  readonly transaction = <T>(
    fn: (tx: SqlClient) => Promise<T>,
    mode?: SqlTransactionMode
  ): Promise<T> =>
    this.sql.begin(postgresTransactionClause(mode), async (tx) => {
      if (this.options.pinSearchPathEachQuery) {
        await tx.unsafe(
          `SET LOCAL search_path TO ${quotePgIdent(this.options.dbScope.schema)}`
        );
      }
      const unpinned = { ...this.options, pinSearchPathEachQuery: false };
      return fn(new BunPostgresSqlClient(tx, unpinned));
    });
}

function isObjectWithKey<K extends string>(
  obj: unknown,
  key: K
): obj is Record<K, unknown> {
  return obj !== null && typeof obj === 'object' && key in obj;
}

function getChanges(result: unknown, rows: unknown[]): number {
  if (isObjectWithKey(result, 'affectedRows')) {
    const n = result.affectedRows;
    if (typeof n === 'number' && Number.isInteger(n) && n >= 0) return n;
  }
  if (isObjectWithKey(result, 'rowCount')) {
    const n = result.rowCount;
    if (typeof n === 'number' && Number.isInteger(n) && n >= 0) return n;
  }
  return rows.length;
}

function getLastInsertRowid(result: unknown, rows: unknown[]): number {
  const fromResult = readLastInsertRowid(result);
  if (fromResult !== undefined) return fromResult;
  return readIdFromFirstRow(rows[0]);
}

function readLastInsertRowid(result: unknown): number | undefined {
  if (!isObjectWithKey(result, 'lastInsertRowid')) return undefined;
  return coerceToNumber(result.lastInsertRowid);
}

function readIdFromFirstRow(first: unknown): number {
  if (first === null || first === undefined) return 0;
  if (!isObjectWithKey(first, 'id')) return 0;
  return coerceToNumber(first.id) ?? 0;
}

function coerceToNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'bigint') {
    const n = bigintToJsonSafe(value);
    return typeof n === 'number' ? n : 0;
  }
  if (typeof value === 'string') return parseInt(value, 10) || 0;
  return undefined;
}
