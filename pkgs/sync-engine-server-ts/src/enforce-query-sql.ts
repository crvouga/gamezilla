import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  classify,
  selectSourceTables,
} from '@pkgs/sync-engine-shared-ts/classify';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';

/**
 * Types a statement as a row query. The wrapper only nests the statement, so
 * the SQL text and bound values sent to the database are unchanged.
 */
export function toRowQuery(query: Sql<unknown>): Sql<QueryRow> {
  return sql<QueryRow>`${query}`;
}

export function enforceEntitySql(
  query: Sql<unknown>,
  limit: number
): Sql<QueryRow> {
  const classified = classify(query);
  if (classified.kind !== 'read') {
    return toRowQuery(query);
  }
  if (classified.hasDeletedAtPredicate) {
    assert.fail(
      'defineQuery.run must not filter on deleted_at (tombstones must sync)'
    );
  }
  let next: Sql<QueryRow> = toRowQuery(query);
  if (!classified.hasDeletedAtColumn && !classified.selectsStar) {
    next = sql<QueryRow>`SELECT *, deleted_at FROM (${query}) AS _sync_q`;
  }
  if (classified.hasLimit) {
    assert.fail(
      'defineQuery.run must not include inline LIMIT; use the query limit field'
    );
  }
  return sql<QueryRow>`${next} LIMIT ${limit + 1}`;
}

export type ResultSql = {
  readonly query: Sql<QueryRow>;
  readonly sources: readonly string[];
};

export function enforceResultSql(
  query: Sql<unknown>,
  queryName: string,
  declaredSources: readonly string[]
): ResultSql {
  const classified = classify(query);
  assert.ok(
    classified.kind === 'read',
    `Result query ${queryName} may only read: authoritative results are never written by a query`,
    { kind: classified.kind }
  );
  const inferred = selectSourceTables(query);
  assert.ok(
    inferred !== null || declaredSources.length > 0,
    `Result query ${queryName}: cannot infer source tables from this statement; declare sources on the query`
  );
  return {
    query: toRowQuery(query),
    sources: [...(inferred ?? [])],
  };
}
