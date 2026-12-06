import { present } from '@pkgs/assert-root-shared-ts/present';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { AccessPath } from './types';

const PK_COL = 'id';
const SNAKE = /^[a-z][a-z0-9_]*$/;

export type SchemaIndex = {
  readonly table: string;
  readonly columns: readonly string[];
  readonly predicate?: string | null;
};

export function pathKeyColumns(path: AccessPath): readonly string[] {
  assert.ok(path !== undefined, 'path required');
  const cols: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < path.equality.length; i++) {
    const c = present(path.equality[i], 'path.equality[i]');
    if (seen.has(c)) continue;
    seen.add(c);
    cols.push(c);
  }
  for (let i = 0; i < path.range.length; i++) {
    const c = present(path.range[i], 'path.range[i]');
    if (seen.has(c)) continue;
    seen.add(c);
    cols.push(c);
  }
  for (let i = 0; i < path.orderBy.length; i++) {
    const c = present(path.orderBy[i], 'path.orderBy[i]');
    if (seen.has(c)) continue;
    seen.add(c);
    cols.push(c);
  }
  return cols;
}

export function isPkOnlyPath(path: AccessPath): boolean {
  if (path.equality.length === 0) return false;
  const eqs = [...new Set(path.equality)];
  if (eqs.length !== 1 || eqs[0] !== PK_COL) return false;
  for (let i = 0; i < path.range.length; i++) {
    if (path.range[i] !== PK_COL) return false;
  }
  for (let i = 0; i < path.orderBy.length; i++) {
    if (path.orderBy[i] !== PK_COL) return false;
  }
  return true;
}

export function schemaCoversPath(
  index: SchemaIndex,
  path: AccessPath
): boolean {
  assert.ok(index !== undefined, 'index required');
  assert.ok(path !== undefined, 'path required');
  if (index.table !== path.table) return false;
  const indexPredicate = index.predicate ?? null;
  if (indexPredicate !== null && indexPredicate !== path.partialPredicate) {
    return false;
  }
  const key = pathKeyColumns(path);
  if (key.length === 0) return false;
  if (index.columns.length < key.length) return false;
  for (let i = 0; i < key.length; i++) {
    if (index.columns[i] !== key[i]) return false;
  }
  return true;
}

export function anySchemaCoversPath(
  indexes: readonly SchemaIndex[],
  path: AccessPath
): boolean {
  assert.ok(Array.isArray(indexes), 'indexes array');
  for (let i = 0; i < indexes.length; i++) {
    if (schemaCoversPath(present(indexes[i], 'indexes[i]'), path)) return true;
  }
  return false;
}

export function assertSnakeCaseTable(name: string, label: string): void {
  assert.ok(typeof name === 'string', `${label}: must be string`);
  assert.ok(name.length > 0, `${label}: non-empty`);
  assert.ok(SNAKE.test(name), `${label}: must be snake_case`, { name });
}

export function pkSchemaIndexes(
  tables: readonly string[]
): readonly SchemaIndex[] {
  assert.ok(Array.isArray(tables), 'tables array');
  const out: SchemaIndex[] = [];
  for (let i = 0; i < tables.length; i++) {
    const table = present(tables[i], 'tables[i]');
    assertSnakeCaseTable(table, 'pkSchemaIndexes table');
    out.push({ table, columns: [PK_COL] });
  }
  return out;
}
