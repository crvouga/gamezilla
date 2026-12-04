export function isRowObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isRowList<T extends Record<string, unknown>>(
  rows: readonly unknown[]
): rows is T[] {
  return rows.every(isRowObject);
}

export function parseRowList<T extends Record<string, unknown>>(
  rows: readonly unknown[]
): T[] {
  if (!isRowList<T>(rows)) {
    throw new Error('SQLite query returned a value that is not a row');
  }
  return rows;
}
