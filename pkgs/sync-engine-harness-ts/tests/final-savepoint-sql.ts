import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

type FaultStage = 'none' | 'observability' | 'fanout';

type StatementHooks = {
  readonly before: (text: string) => void;
  readonly after: (text: string) => void;
};

function faultMatches(stage: FaultStage, text: string): boolean {
  if (stage === 'observability') {
    return text.includes('INSERT INTO sync_engine_observability_events');
  }
  return (
    stage === 'fanout' && text.includes('INSERT INTO sync_engine_topic_seq')
  );
}

// Statements are observed on the root client and on the transaction it opens.
// A transaction opened inside an observed transaction is delegated unobserved.
function observeStatements(
  db: SqlClient,
  hooks: StatementHooks,
  transaction: SqlClient['transaction']
): SqlClient {
  return {
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    prepare: (q) => db.prepare(q),
    query: async (q) => {
      hooks.before(q.sql);
      const rows = await db.query(q);
      hooks.after(q.sql);
      return rows;
    },
    run: async (q) => {
      hooks.before(q.sql);
      const result = await db.run(q);
      hooks.after(q.sql);
      return result;
    },
    transaction,
  };
}

export function observeFinalSavepointSql(inner: SqlClient) {
  const statements: string[] = [];
  let depth = 0;
  let maxDepth = 0;
  let fault: FaultStage = 'none';
  let faultAt = 1;
  let calls = 0;
  const hooks: StatementHooks = {
    before: (text) => {
      statements.push(text);
      if (faultMatches(fault, text) && ++calls === faultAt) {
        throw new Error('Literal late transaction failure');
      }
    },
    after: (text) => {
      if (text === 'SAVEPOINT sync_engine_mutation') {
        maxDepth = Math.max(maxDepth, ++depth);
      }
      if (text === 'RELEASE SAVEPOINT sync_engine_mutation') depth--;
    },
  };
  const wrap = (db: SqlClient): SqlClient =>
    observeStatements(db, hooks, async (body) => {
      try {
        return await db.transaction((tx) =>
          body(observeStatements(tx, hooks, (nested) => tx.transaction(nested)))
        );
      } finally {
        depth = 0;
      }
    });
  return {
    db: wrap(inner),
    statements,
    maxDepth: () => maxDepth,
    arm: (stage: FaultStage, at = 1) => {
      fault = stage;
      faultAt = at;
      calls = 0;
    },
  };
}
