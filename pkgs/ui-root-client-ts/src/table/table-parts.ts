import type { JSX } from '@solidjs/web';
import { spaced } from '../layout-classes';

export type TableAlign = 'start' | 'center' | 'end';

export type TableSortDirection = 'ascending' | 'descending';

export type TableSort = {
  readonly key: string;
  readonly direction: TableSortDirection;
};

export type TableColumn<R> = {
  readonly key: string;
  readonly header: string;
  readonly align?: TableAlign | undefined;
  readonly width?: 'auto' | 'min' | undefined;
  readonly primary?: boolean | undefined;
  readonly sortValue?: ((row: R) => string | number) | undefined;
  readonly render: (row: R) => JSX.Element;
};

const ALIGN: Readonly<Record<TableAlign, string>> = {
  start: 'text-start',
  center: 'text-center',
  end: 'text-end',
};

export const PRESSABLE_ROW =
  'cursor-pointer transition-colors motion-reduce:transition-none hover:bg-interactive-hover active:bg-interactive-press focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:-outline-offset-2';

export function cellClass<R>(column: TableColumn<R>): string {
  return spaced([
    'px-ui-md py-ui-sm align-middle',
    ALIGN[column.align ?? 'start'],
    column.width === 'min' ? 'w-px whitespace-nowrap' : undefined,
  ]);
}

/**
 * The type inside a cell. `.text` wraps by default, so a `width="min"`
 * column keeps its header and values on one line here, not just on the cell.
 */
export function cellTextClass<R>(column: TableColumn<R>, type: string): string {
  return spaced([
    'text',
    type,
    column.width === 'min' ? 'whitespace-nowrap' : undefined,
  ]);
}

export function rowTestId(
  testId: string | undefined,
  key: string
): string | undefined {
  return testId === undefined ? undefined : `${testId}-${key}`;
}

export function nextSort(
  current: TableSort | undefined,
  key: string
): TableSort {
  if (current?.key !== key) return { key, direction: 'ascending' };
  return {
    key,
    direction: current.direction === 'ascending' ? 'descending' : 'ascending',
  };
}

function compareValues(
  collator: Intl.Collator,
  a: string | number,
  b: string | number
): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return collator.compare(String(a), String(b));
}

export function sortRows<R>(
  rows: readonly R[],
  columns: readonly TableColumn<R>[],
  sort: TableSort | undefined,
  locale: string
): readonly R[] {
  const value = columns.find((column) => column.key === sort?.key)?.sortValue;
  if (sort === undefined || value === undefined) return rows;
  const sign = sort.direction === 'ascending' ? 1 : -1;
  const collator = new Intl.Collator(locale, {
    numeric: true,
    sensitivity: 'base',
  });
  return rows
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        sign * compareValues(collator, value(a.row), value(b.row)) ||
        a.index - b.index
    )
    .map((entry) => entry.row);
}

export function ariaSort<R>(
  column: TableColumn<R>,
  sort: TableSort | undefined
): 'ascending' | 'descending' | 'none' | undefined {
  if (column.sortValue === undefined) return undefined;
  return sort?.key === column.key ? sort.direction : 'none';
}
