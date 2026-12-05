import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

type Recorder = (statement: string) => void;

function observedClient(
  db: SqlClient,
  record: Recorder,
  transaction: SqlClient['transaction']
): SqlClient {
  return {
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    prepare: (query) => db.prepare(query),
    query: (query) => {
      record(query.sql);
      return db.query(query);
    },
    run: (query) => {
      record(query.sql);
      return db.run(query);
    },
    transaction,
  };
}

export function observeForegroundSql(inner: SqlClient) {
  const statements: string[] = [];
  const record: Recorder = (statement) => {
    statements.push(statement);
  };
  const observeTransactionClient = (tx: SqlClient): SqlClient =>
    observedClient(tx, record, (body) => tx.transaction(body));
  const db = observedClient(inner, record, (body) =>
    inner.transaction((tx) => body(observeTransactionClient(tx)))
  );
  return { db, statements };
}
