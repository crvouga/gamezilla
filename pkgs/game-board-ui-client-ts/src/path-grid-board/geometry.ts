import {
  pathPoints,
  pathX,
  pathY,
} from '@pkgs/game-ui-client-ts/game-tile/board-art';

type Link = readonly [number, number];
export type PathTerrain = {
  readonly hex: boolean;
  readonly holes: ReadonlySet<number>;
  readonly bridges: ReadonlySet<number>;
  readonly portals: readonly Link[];
  readonly walls: readonly Link[];
};
type Grid = {
  readonly columns: number;
  readonly rows: number;
  readonly terrain?: PathTerrain | undefined;
};
type Point = { x: number; y: number };
const PITCH = Math.sqrt(3) / 2;
export function extent(grid: Grid) {
  return gridSize(grid.columns, grid.rows, grid.terrain?.hex === true);
}
function gridSize(columns: number, rows: number, hex: boolean) {
  return hex
    ? { width: columns + 0.5, height: (rows + 1 / 3) * PITCH }
    : { width: columns, height: rows };
}
export function center(grid: Grid, index: number): Point {
  const row = Math.floor(index / grid.columns);
  return grid.terrain?.hex
    ? {
        x: ((index % grid.columns) + 0.5 + 0.5 * (row % 2)) * 100,
        y: (row + 2 / 3) * PITCH * 100,
      }
    : { x: pathX(index, grid.columns), y: pathY(index, grid.columns) };
}
export function cellBox(grid: Grid, index: number) {
  if (!grid.terrain?.hex) return {};
  const { width, height } = extent(grid);
  const p = center(grid, index);
  return {
    left: `${(p.x - 50) / width}%`,
    top: `${(p.y - 50 / PITCH) / height}%`,
    width: `${100 / width}%`,
    height: `${100 / PITCH / height}%`,
  };
}
export function hexAt(grid: Grid, p: Point): number | null {
  const { width, height } = extent(grid);
  const x = (p.x * width) / grid.columns,
    y = (p.y * height) / grid.rows;
  const row = Math.round(y / PITCH - 2 / 3);
  for (
    let r = Math.max(0, row - 1);
    r <= Math.min(row + 1, grid.rows - 1);
    r++
  ) {
    const c = Math.floor(x - (r % 2) * 0.5);
    if (c < 0 || c >= grid.columns) continue;
    const dx = Math.abs(x - c - 0.5 - (r % 2) * 0.5);
    const dy = Math.abs(y - (r + 2 / 3) * PITCH);
    if (dx + dy * Math.sqrt(3) <= 1 + 1e-8) return r * grid.columns + c;
  }
  return null;
}
const TRACE_RADIUS = PITCH / 2;

export function hexSegment(
  grid: Grid,
  from: Point,
  to: Point,
  last: number
): number[] {
  const { width, height } = extent(grid);
  const delta = { x: to.x - from.x, y: to.y - from.y };
  const count = Math.ceil(Math.hypot(delta.x, delta.y) * 6);
  const cells: number[] = [];
  let accepted = last;
  for (let i = 1; i <= count; i++) {
    const sample = {
      x: from.x + (delta.x * i) / count,
      y: from.y + (delta.y * i) / count,
    };
    const next = hexAt(grid, sample);
    if (next === null || next === accepted) continue;
    const c = center(grid, next);
    const dx = (sample.x * width) / grid.columns - c.x / 100;
    const dy = (sample.y * height) / grid.rows - c.y / 100;
    if (dx * dx + dy * dy > TRACE_RADIUS * TRACE_RADIUS) continue;
    cells.push(next);
    accepted = next;
  }
  return cells;
}
export function hexKey(grid: Grid, index: number, key: string): number | null {
  const row = Math.floor(index / grid.columns);
  const col = index % grid.columns;
  if (!['q', 'e', 'z', 'c'].includes(key)) return null;
  const left = ['q', 'z'].includes(key);
  const x = col + (row % 2) - (left ? 1 : 0);
  const y = row + (key === 'q' || key === 'e' ? -1 : 1);
  return x >= 0 && y >= 0 && x < grid.columns && y < grid.rows
    ? y * grid.columns + x
    : index;
}
export function runs(grid: Grid, cells: readonly number[]): string[] {
  if (!grid.terrain?.hex && !grid.terrain?.portals.length)
    return [pathPoints(cells, grid.columns)];
  const sections: string[] = [];
  let points = '';
  let last: number | undefined;
  for (const cell of cells) {
    if (
      last !== undefined &&
      grid.terrain.portals.some(
        (link) => link.includes(cell) && link.includes(last ?? -1)
      )
    ) {
      sections.push(points);
      points = '';
    }
    const { x, y } = center(grid, cell);
    points += `${points ? ' ' : ''}${x},${y}`;
    last = cell;
  }
  return [...sections, points];
}
