import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { compileQuery } from './sql-map-statements';
import type { ColRef, Query } from './sql-map-types';

type _SqlMapValuesNotSqlValues = [NonNullable<Query['values']>] extends [
  Sql['values'],
]
  ? never
  : true;
true satisfies _SqlMapValuesNotSqlValues;

export function sqlMap(query: Query): Sql {
  assert.ok(
    query !== null && typeof query === 'object' && !Array.isArray(query),
    'sqlMap: query must be an object',
    { query }
  );
  return compileQuery(query);
}

export function col(name: string): ColRef {
  assert.string(name, 'sqlMap: col() expects a string', { name });
  assert.ok(name.length > 0, 'sqlMap: col() name must be non-empty', { name });
  return { col: name };
}
