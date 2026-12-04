import { present } from '@pkgs/assert-root-shared-ts/present';
export const BOARD_SIZE = 10;
const COLUMN_LETTERS = 'abcdefghij';
export const SHIP_IDS = [
  'carrier',
  'battleship',
  'cruiser',
  'submarine',
  'destroyer',
] as const;
export type ShipId = (typeof SHIP_IDS)[number];
export type Ship = { readonly id: ShipId; readonly length: number };
export const SHIPS: readonly Ship[] = [
  { id: 'carrier', length: 5 },
  { id: 'battleship', length: 4 },
  { id: 'cruiser', length: 3 },
  { id: 'submarine', length: 3 },
  { id: 'destroyer', length: 2 },
];
export const FLEET_CELL_COUNT = 17;
const CELL_PATTERN = /^([a-j])(10|[1-9])$/;

export function cellAt(column: number, row: number): string {
  return `${COLUMN_LETTERS[column]}${row + 1}`;
}
export const CELLS: readonly string[] = Array.from(
  { length: BOARD_SIZE * BOARD_SIZE },
  (_, index) => cellAt(index % BOARD_SIZE, Math.floor(index / BOARD_SIZE))
);
export type CellCoordinates = { readonly column: number; readonly row: number };
export function cellCoordinates(cell: string): CellCoordinates | null {
  const match = CELL_PATTERN.exec(cell);
  if (match === null) return null;
  return {
    column: COLUMN_LETTERS.indexOf(present(match[1], 'match[1]')),
    row: Number(match[2]) - 1,
  };
}
export function isCell(cell: string): boolean {
  return CELL_PATTERN.test(cell);
}
export function cellIndex(cell: string): number | null {
  const at = cellCoordinates(cell);
  return at === null ? null : at.row * BOARD_SIZE + at.column;
}
export function cellLabel(cell: string): string {
  return cell.toUpperCase();
}
export function offsetCell(
  cell: string,
  delta: { readonly dc: number; readonly dr: number },
  steps = 1
): string | null {
  const at = cellCoordinates(cell);
  if (at === null) return null;
  const column = at.column + delta.dc * steps;
  const row = at.row + delta.dr * steps;
  return column >= 0 && column < BOARD_SIZE && row >= 0 && row < BOARD_SIZE
    ? cellAt(column, row)
    : null;
}
export const ORTHOGONAL = [
  { dc: 1, dr: 0 },
  { dc: -1, dr: 0 },
  { dc: 0, dr: 1 },
  { dc: 0, dr: -1 },
] as const;
export function orthogonalNeighbours(cell: string): readonly string[] {
  return ORTHOGONAL.map((delta) => offsetCell(cell, delta)).filter(
    (next): next is string => next !== null
  );
}
export function shipLength(id: ShipId): number {
  return present(
    SHIPS.find((ship) => ship.id === id),
    'SHIPS.find((ship) => ship.id === id)'
  ).length;
}
const SHIP_ID_NAMES: readonly string[] = SHIP_IDS;
export function isShipId(value: string): value is ShipId {
  return SHIP_ID_NAMES.includes(value);
}
