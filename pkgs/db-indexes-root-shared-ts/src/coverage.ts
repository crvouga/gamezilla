import { assert } from '@pkgs/assert-root-shared-ts/singleton';

const PK_COL = 'id';

export function isPkServed(path: {
  readonly equality: readonly string[];
  readonly range: readonly string[];
  readonly orderBy: readonly string[];
}): boolean {
  if (path.equality.includes(PK_COL)) return true;
  if (path.equality.length > 0) return false;
  const leading = path.range[0] ?? path.orderBy[0];
  return leading === PK_COL;
}

export function predicateServes(
  indexPredicate: string | null,
  pathPredicate: string | null
): boolean {
  return indexPredicate === null || indexPredicate === pathPredicate;
}

export function keyServes(
  indexColumns: readonly string[],
  keyColumns: readonly string[],
  equalityColumns: number
): boolean {
  assert.ok(
    equalityColumns >= 0 && equalityColumns <= keyColumns.length,
    'equalityColumns within key'
  );
  if (keyColumns.length === 0) return false;
  if (indexColumns.length < keyColumns.length) return false;
  const lookup = new Set(keyColumns.slice(0, equalityColumns));
  for (let i = 0; i < equalityColumns; i++) {
    if (!lookup.has(indexColumns[i] ?? '')) return false;
  }
  for (let i = equalityColumns; i < keyColumns.length; i++) {
    if (indexColumns[i] !== keyColumns[i]) return false;
  }
  return true;
}
