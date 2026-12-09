import type {
  PostgresSqlClient,
  PreparedStatement,
  RunResult,
  SqlClient,
  SqlTransactionMode,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { propagateRequestMeta } from '@pkgs/sql-client-root-shared-ts/statement-cache';
import type { Sql, Value } from '@pkgs/sql-root-shared-ts/sql';
import {
  createPgSessionClient,
  pgQueryRows,
  pgQueryWithOptionalSearchPathPin,
  pgRunResultFromQuery,
  postgresTransactionClause,
} from './impl-pg-shared';
import type { Client, QueryResult, QueryResultRow } from './pg-types';
import { assertPgSessionSchema, setPgSessionSchema } from './session-schema';

export class SqlClientImplPgClient implements PostgresSqlClient {
  private exclusiveTail: Promise<void> = Promise.resolve();
  private exclusiveDepth = 0;
  private activeQueries = 0;
  private queryDrainWaiters: Array<() => void> = [];

  constructor(
    private readonly client: Client,
    readonly dbScope: PostgresDbScope,
    private readonly pinSearchPathEachQuery = false
  ) {}

  private waitForQueriesToDrain(): Promise<void> {
    if (this.activeQueries === 0) return Promise.resolve();
    return new Promise((resolve) => {
      this.queryDrainWaiters.push(resolve);
    });
  }

  private runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    this.exclusiveDepth += 1;
    const prev = this.exclusiveTail;
    let release = (): void => undefined;
    this.exclusiveTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    return prev
      .then(() => this.waitForQueriesToDrain())
      .then(fn)
      .finally(() => {
        this.exclusiveDepth -= 1;
        release();
      });
  }

  async connect(): Promise<void> {
    await setPgSessionSchema(this.client, this.dbScope);
    await assertPgSessionSchema(this.client, this.dbScope);
  }

  async disconnect(): Promise<void> {
    await this.client.end();
  }

  private executePgQuery<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[]
  ): Promise<QueryResult<T>> {
    this.activeQueries += 1;
    return pgQueryWithOptionalSearchPathPin<T>({
      queryable: this.client,
      dbScope: this.dbScope,
      pinSearchPathEachQuery: this.pinSearchPathEachQuery,
      sql,
      params,
    }).finally(() => {
      this.activeQueries -= 1;
      if (this.activeQueries === 0 && this.queryDrainWaiters.length > 0) {
        const waiters = this.queryDrainWaiters;
        this.queryDrainWaiters = [];
        for (const wake of waiters) wake();
      }
    });
  }

  private async waitThenExecutePgQuery<
    T extends QueryResultRow = QueryResultRow,
  >(sql: string, params?: unknown[]): Promise<QueryResult<T>> {
    for (let step = 0; step < 10_000 && this.exclusiveDepth > 0; step += 1) {
      await this.exclusiveTail;
    }
    return this.executePgQuery<T>(sql, params);
  }

  private pgQuery<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[]
  ): Promise<QueryResult<T>> {
    if (this.pinSearchPathEachQuery) {
      return this.runExclusive(() => this.executePgQuery<T>(sql, params));
    }
    if (this.exclusiveDepth === 0) {
      return this.executePgQuery<T>(sql, params);
    }
    return this.waitThenExecutePgQuery<T>(sql, params);
  }

  async query<T extends Record<string, unknown>>(query: Sql<T>): Promise<T[]> {
    const res = await this.pgQuery<T>(query.sql, [...query.values]);
    return pgQueryRows<T>(res);
  }

  async run(query: Sql<unknown>): Promise<RunResult> {
    const res = await this.pgQuery(query.sql, [...query.values]);
    return pgRunResultFromQuery(res);
  }

  prepare<T extends Record<string, unknown>>(
    query: Sql<T>
  ): PreparedStatement<T> {
    const text = query.sql;
    return {
      query: async (params?: Value[]) => {
        const res = await this.pgQuery<T>(text, params);
        return pgQueryRows<T>(res);
      },
      run: async (params?: Value[]) => {
        const res = await this.pgQuery(text, params);
        return pgRunResultFromQuery(res);
      },
    };
  }

  transaction<T>(
    fn: (tx: SqlClient) => Promise<T>,
    mode?: SqlTransactionMode
  ): Promise<T> {
    return this.runExclusive(async () => {
      const beginSql = `BEGIN ${postgresTransactionClause(mode)}`;
      const txSql = propagateRequestMeta(
        this,
        createPgSessionClient(this.client, this.dbScope)
      );
      if (this.client.pipeline === true && !this.pinSearchPathEachQuery) {
        let beginFailed = false;
        let beginError: unknown;
        const beginPromise = this.client
          .query(beginSql)
          .catch((error: unknown) => {
            beginFailed = true;
            beginError = error;
          });
        try {
          const out = await fn(txSql);
          await beginPromise;
          if (beginFailed) throw beginError;
          await this.client.query('COMMIT');
          return out;
        } catch (err) {
          await beginPromise;
          if (beginFailed) throw beginError;
          await this.client.query('ROLLBACK');
          throw err;
        }
      }
      await this.client.query(beginSql);
      try {
        if (this.pinSearchPathEachQuery) {
          await setPgSessionSchema(this.client, this.dbScope);
        }
        const out = await fn(txSql);
        await this.client.query('COMMIT');
        return out;
      } catch (err) {
        await this.client.query('ROLLBACK');
        throw err;
      }
    });
  }
}
