import type { Point } from './board-camera';

type Span = { first: DOMRect; last: DOMRect };
type Axis = { line: number; gap: number };

function gridSpan(board: HTMLElement): Span | null {
  const first = board
    .querySelector('[data-cell="a9"]')
    ?.getBoundingClientRect();
  const last = board.querySelector('[data-cell="i1"]')?.getBoundingClientRect();
  if (!first || !last || last.left <= first.left || last.top <= first.top)
    return null;
  return { first, last };
}

function insideSpan(point: Point, { first, last }: Span): boolean {
  return !(
    point.x < first.left ||
    point.x > last.right ||
    point.y < first.top ||
    point.y > last.bottom
  );
}

function snap(coordinate: number): Axis {
  const line = Math.round(coordinate);
  const gap = line > 0 && line < 9 ? Math.abs(line - coordinate) : 1;
  return { line, gap };
}

function wallName(column: Axis, row: Axis): string {
  const file = Math.max(1, Math.min(8, column.line));
  const rank = 9 - Math.max(1, Math.min(8, row.line));
  const orientation = row.gap <= column.gap ? 'h' : 'v';
  return String.fromCharCode(96 + file) + rank + orientation;
}

export function wallAtPoint(board: HTMLElement, point: Point): string | null {
  const span = gridSpan(board);
  if (!span || !insideSpan(point, span)) return null;
  const { first, last } = span;
  const x =
    ((point.x - first.left - first.width / 2) * 8) / (last.left - first.left) +
    0.5;
  const y =
    ((point.y - first.top - first.height / 2) * 8) / (last.top - first.top) +
    0.5;
  const column = snap(x);
  const row = snap(y);
  if (Math.min(column.gap, row.gap) > 0.2) return null;
  return wallName(column, row);
}

function clampLine(coordinate: number): number {
  return Math.max(1, Math.min(8, Math.round(coordinate)));
}

export function wallSlotAtPoint(
  board: HTMLElement,
  point: Point,
  orientation: 'h' | 'v'
): string | null {
  const span = gridSpan(board);
  if (!span || !insideSpan(point, span)) return null;
  const { first, last } = span;
  const x = (point.x - first.left) / ((last.left - first.left) / 8);
  const y = (point.y - first.top) / ((last.top - first.top) / 8);
  const file = clampLine(x);
  const rank = 9 - clampLine(y);
  return String.fromCharCode(96 + file) + rank + orientation;
}
