import type { DialectName } from './dialect-sql';
import { resolveDialectSql } from './dialect-sql';
import type { DeclaredColumn } from './types';

export function resolveBackfillSql(
  col: DeclaredColumn,
  dialect: DialectName
): string | null {
  if (col.backfill !== undefined) {
    if ('from' in col.backfill) {
      return quoteIdent(col.backfill.from);
    }
    return resolveDialectSql(col.backfill.sql, dialect);
  }
  if (col.renamedFrom !== undefined) {
    return quoteIdent(col.renamedFrom);
  }
  if (col.widenedFrom !== undefined) {
    return quoteIdent(col.widenedFrom);
  }
  return null;
}

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}
