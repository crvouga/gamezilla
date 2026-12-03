import type { BackfillExpression } from './backfill-expression';
import { columnBackfill, parseBackfillExpression } from './backfill-expression';
import type { DeclaredColumn } from './types';

export function resolveBackfill(
  col: DeclaredColumn
): BackfillExpression | null {
  if (col.backfill !== undefined) {
    if ('from' in col.backfill) return columnBackfill(col.backfill.from);
    return parseBackfillExpression(col.backfill.sql);
  }
  if (col.renamedFrom !== undefined) return columnBackfill(col.renamedFrom);
  if (col.widenedFrom !== undefined) return columnBackfill(col.widenedFrom);
  return null;
}
