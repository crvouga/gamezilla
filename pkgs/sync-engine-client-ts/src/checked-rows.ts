function isRowObject(value: unknown): boolean {
  return typeof value === 'object' && value !== null;
}

/**
 * Runtime check that every value is a row object. The `Sql<T>` row constraint
 * promises no more than that, so this is the narrowing the types can state.
 */
export function isRowRecords<T extends Record<string, unknown>>(
  rows: readonly unknown[]
): rows is T[] {
  return rows.every(isRowObject);
}
