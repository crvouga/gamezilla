import type {
  DataTableLoadPage,
  DataTableLoadPageParams,
  DataTableOrderDir,
} from './data-table-types';

export function createMemoryPageLoader<T>(
  getRows: () => readonly T[],
  compare?: (a: T, b: T, orderBy: string, orderDir: DataTableOrderDir) => number
): DataTableLoadPage<T> {
  return (params: DataTableLoadPageParams) => {
    const { offset, limit, orderBy, orderDir } = params;
    const rows = [...getRows()];
    if (orderBy != null && compare != null) {
      rows.sort((a, b) => compare(a, b, orderBy, orderDir));
    }
    const totalCount = rows.length;
    const page = rows.slice(offset, offset + limit);
    return Promise.resolve({ rows: page, totalCount });
  };
}
