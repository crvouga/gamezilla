import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { Sql, type Value } from '@pkgs/sql-root-shared-ts/sql';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';

export function rowQuery(query: Sql<unknown>): Sql<QueryRow> {
  return new Sql<QueryRow>([...query.strings], [...query.values]);
}

export function rowsOf(
  db: Pick<SqlClient, 'query'>
): (query: Sql<unknown>) => Promise<QueryRow[]> {
  return (query) => db.query(rowQuery(query));
}

export function sqliteBindings(
  values: readonly Value[]
): (string | number | null)[] {
  return values.map((value) => {
    if (typeof value === 'string' || typeof value === 'number') return value;
    if (value === null) return null;
    throw new Error(`value cannot be bound to sqlite: ${String(value)}`);
  });
}
