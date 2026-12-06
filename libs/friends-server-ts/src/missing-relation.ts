import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';

type QueryDb = QueryCtx['db'];

const MISSING_RELATION = /no such table|relation "[^"]+" does not exist/;

export function isMissingRelation(err: unknown): boolean {
  return MISSING_RELATION.test(String(err));
}

export async function rowsOrEmpty(
  db: QueryDb,
  statement: Sql<unknown>
): Promise<readonly QueryRow[]> {
  try {
    return await db.query(statement);
  } catch (err) {
    if (isMissingRelation(err)) return [];
    throw err;
  }
}
