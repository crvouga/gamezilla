type ResultRow = Readonly<Record<string, unknown>>;

const INDEX_HEADER = '(index)';

const CELL_PADDING = 2;

/** Renders rows as a box-drawn table, one row per record, columns in first-seen key order. */
export function renderResultTable(rows: readonly ResultRow[]): string {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const head = [INDEX_HEADER, ...columns];
  const body = rows.map((row, index) => [
    String(index),
    ...columns.map((column) =>
      Object.hasOwn(row, column) ? formatCell(row[column]) : ''
    ),
  ]);
  return formatTable(head, body);
}

function formatCell(value: unknown): string {
  if (typeof value === 'string') return `'${value}'`;
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'object' && value !== null) {
    return JSON.stringify(value, (_key, nested: unknown) =>
      typeof nested === 'bigint' ? `${nested}n` : nested
    );
  }
  return String(value);
}

function formatTable(
  head: readonly string[],
  body: readonly string[][]
): string {
  const widths = head.map((title, index) =>
    body.reduce(
      (max, row) => Math.max(max, (row[index] ?? '').length),
      title.length
    )
  );
  const divider = widths.map((width) => '─'.repeat(width + CELL_PADDING));
  const lines = [
    `┌${divider.join('┬')}┐`,
    renderRow(head, widths),
    `├${divider.join('┼')}┤`,
    ...body.map((row) => renderRow(row, widths)),
    `└${divider.join('┴')}┘`,
  ];
  return lines.join('\n');
}

function renderRow(
  cells: readonly string[],
  widths: readonly number[]
): string {
  const padded = cells.map((cell, index) =>
    centerCell(cell, widths[index] ?? cell.length)
  );
  return `│ ${padded.join(' │ ')} │`;
}

function centerCell(cell: string, width: number): string {
  const needed = width - cell.length;
  return `${' '.repeat(Math.floor(needed / 2))}${cell}${' '.repeat(Math.ceil(needed / 2))}`;
}
