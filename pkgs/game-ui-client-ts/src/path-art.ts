/** Geometry in hundredths of a cell, shared by the board and its miniature. */
export const PATH_ART = {
  canvas: 'var(--ui-color-game-numberlink-canvas)',
  grid: 'var(--ui-color-game-numberlink-surface)',
  diameter: 74,
  width: 32,
  stitches: ['1 26', '16 16', '1 12 1 25', '24 14 1 14', 'none', '36 18'],
} as const;

export type PathTone =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'purple';

export function pathColor(tone: PathTone): string {
  return `var(--ui-color-path-${tone})`;
}

export function pathX(cell: number, columns: number): number {
  return ((cell % columns) + 0.5) * 100;
}

export function pathY(cell: number, columns: number): number {
  return (Math.floor(cell / columns) + 0.5) * 100;
}

export function pathPoints(cells: readonly number[], columns: number): string {
  return cells
    .map((cell) => `${pathX(cell, columns)},${pathY(cell, columns)}`)
    .join(' ');
}
