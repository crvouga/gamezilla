import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

type FaultStage = 'none' | 'observability' | 'fanout';

type SavepointTracker = {
  readonly statements: string[];
  depth: number;
  maxDepth: number;
  fault: FaultStage;
  faultAt: number;
  calls: number;
};

function faultMatches(tracker: SavepointTracker, text: string): boolean {
  if (tracker.fault === 'observability')
    return text.includes('INSERT INTO sync_engine_observability_events');
  return (
    tracker.fault === 'fanout' &&
    text.includes('INSERT INTO sync_engine_topic_seq')
  );
}

function beforeStatement(tracker: SavepointTracker, text: string): void {
  tracker.statements.push(text);
  if (faultMatches(tracker, text) && ++tracker.calls === tracker.faultAt)
    throw new Error('Literal late transaction failure');
}

function afterStatement(tracker: SavepointTracker, text: string): void {
  if (text === 'SAVEPOINT sync_engine_mutation')
    tracker.maxDepth = Math.max(tracker.maxDepth, ++tracker.depth);
  if (text === 'RELEASE SAVEPOINT sync_engine_mutation') tracker.depth--;
}

function wrapStatements(
  tracker: SavepointTracker,
  db: SqlClient
): Omit<SqlClient, 'transaction'> {
  return {
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    prepare: (q) => db.prepare(q),
    query: async (q) => {
      beforeStatement(tracker, q.sql);
      const rows = await db.query(q);
      afterStatement(tracker, q.sql);
      return rows;
    },
    run: async (q) => {
      beforeStatement(tracker, q.sql);
      const result = await db.run(q);
      afterStatement(tracker, q.sql);
      return result;
    },
  };
}

function wrapClient(tracker: SavepointTracker, db: SqlClient): SqlClient {
  return {
    ...wrapStatements(tracker, db),
    transaction: async (body) => {
      try {
        return await db.transaction((tx) =>
          body({
            ...wrapStatements(tracker, tx),
            transaction: (nested) => tx.transaction(nested),
          })
        );
      } finally {
        tracker.depth = 0;
      }
    },
  };
}

export function observeFinalSavepointSql(inner: SqlClient) {
  const tracker: SavepointTracker = {
    statements: [],
    depth: 0,
    maxDepth: 0,
    fault: 'none',
    faultAt: 1,
    calls: 0,
  };
  return {
    db: wrapClient(tracker, inner),
    statements: tracker.statements,
    maxDepth: () => tracker.maxDepth,
    arm: (stage: FaultStage, at = 1) => {
      tracker.fault = stage;
      tracker.faultAt = at;
      tracker.calls = 0;
    },
  };
}
