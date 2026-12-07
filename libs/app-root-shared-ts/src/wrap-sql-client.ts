import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import { serializeTraceContext } from '@pkgs/observability-root-shared-ts/correlation';
import { activeSpan, withSpan } from '@pkgs/observability-root-shared-ts/span';
import type {
  SqlClient,
  SqlTransactionMode,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { propagateRequestMeta } from '@pkgs/sql-client-root-shared-ts/statement-cache';
import { Sql } from '@pkgs/sql-root-shared-ts/sql';

const MAX_QUERY_TEXT_LENGTH = 2_000;

function sqlOperation(statement: string): string {
  return statement.trimStart().split(/\s+/, 1)[0]?.toUpperCase() ?? 'UNKNOWN';
}

function truncateStatement(statement: string): string {
  if (statement.length <= MAX_QUERY_TEXT_LENGTH) return statement;
  return `${statement.slice(0, MAX_QUERY_TEXT_LENGTH)}…`;
}

function withSqlCommenter<T>(query: Sql<T>): Sql<T> {
  const span = activeSpan();
  if (span === undefined || (span.spanContext().traceFlags & 1) === 0) {
    return query;
  }
  const traceparent = serializeTraceContext();
  if (traceparent === undefined) return query;
  const strings = [...query.strings];
  const last = strings.length - 1;
  strings[last] = `${strings[last]} /*traceparent='${traceparent}'*/`;
  return new Sql<T>(strings, query.values);
}

async function runObservedSql<Q, R>(
  query: Sql<Q>,
  run: (observed: Sql<Q>) => Promise<R>
): Promise<R> {
  return withSpan('db.query', () => run(withSqlCommenter(query)), {
    [ATTR.DB_SYSTEM_NAME]: 'postgresql',
    [ATTR.DB_OPERATION_NAME]: sqlOperation(query.sql),
    [ATTR.DB_QUERY_TEXT]: truncateStatement(query.sql),
    [ATTR.CODE_FILE_PATH]: 'libs/app-root-shared-ts/src/wrap-sql-client.ts',
    [ATTR.CODE_FUNCTION_NAME]: 'runObservedSql',
  });
}

type SqlClientObserver = (inner: SqlClient) => SqlClient;

function observeSqlClient(
  inner: SqlClient,
  observeNested: SqlClientObserver
): SqlClient {
  return propagateRequestMeta(inner, {
    ...('dbScope' in inner && inner.dbScope !== undefined
      ? { dbScope: inner.dbScope }
      : {}),
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    query: <T extends Record<string, unknown>>(query: Sql<T>) =>
      runObservedSql(query, (observed) => inner.query(observed)),
    run: (query: Sql<unknown>) =>
      runObservedSql(query, (observed) => inner.run(observed)),
    transaction: <T>(
      fn: (tx: SqlClient) => Promise<T>,
      mode?: SqlTransactionMode
    ) =>
      withSpan(
        'db.transaction',
        () =>
          inner.transaction(
            (tx) => fn(observeNested(propagateRequestMeta(inner, tx))),
            mode
          ),
        {
          [ATTR.DB_SYSTEM_NAME]: 'postgresql',
          [ATTR.CODE_FILE_PATH]:
            'libs/app-root-shared-ts/src/wrap-sql-client.ts',
          [ATTR.CODE_FUNCTION_NAME]: 'transaction',
        }
      ),
    prepare: <T extends Record<string, unknown>>(query: Sql<T>) =>
      inner.prepare(query),
  });
}

const sqlClientObservers: { readonly observe: SqlClientObserver } = {
  observe: (inner) => observeSqlClient(inner, sqlClientObservers.observe),
};

export const wrapSqlClientForObservability: SqlClientObserver =
  sqlClientObservers.observe;
