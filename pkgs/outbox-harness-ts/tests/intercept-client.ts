import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

export type StatementInterceptor = (statement: string) => void;

function interceptStatements(
  inner: SqlClient,
  intercept: StatementInterceptor
): SqlClient {
  return {
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    prepare: (query) => inner.prepare(query),
    query: (query) => {
      intercept(query.sql);
      return inner.query(query);
    },
    run: (query) => {
      intercept(query.sql);
      return inner.run(query);
    },
    transaction: (fn) => inner.transaction(fn),
  };
}

export function interceptClient(
  db: SqlClient,
  newInterceptor: () => StatementInterceptor
): SqlClient {
  return {
    ...interceptStatements(db, newInterceptor()),
    transaction: (fn) =>
      db.transaction((tx) => fn(interceptStatements(tx, newInterceptor()))),
  };
}
