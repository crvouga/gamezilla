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

export function cellAt(column: number, row: number): string {
  return `${COLUMN_LETTERS[column]}${row + 1}`;
}
export const CELLS: readonly string[] = Array.from(
  { length: BOARD_SIZE * BOARD_SIZE },
  (_, index) => cellAt(index % BOARD_SIZE, Math.floor(index / BOARD_SIZE))
);
export type CellCoordinates = { readonly column: number; readonly row: number };
const CELL_COORDS = new Map<string, CellCoordinates>(
  CELLS.map((cell, index): [string, CellCoordinates] => [
    cell,
    Object.freeze({
      column: index % BOARD_SIZE,
      row: Math.floor(index / BOARD_SIZE),
    }),
  ])
);
const SHIP_LENGTH = new Map<ShipId, number>(
  SHIPS.map((ship): [ShipId, number] => [ship.id, ship.length])
);
export function cellCoordinates(cell: string): CellCoordinates | null {
  return CELL_COORDS.get(cell) ?? null;
}
export function isCell(cell: string): boolean {
  return CELL_COORDS.has(cell);
}
export function cellIndex(cell: string): number | null {
  const at = CELL_COORDS.get(cell);
  return at === undefined ? null : at.row * BOARD_SIZE + at.column;
}
export function cellLabel(cell: string): string {
  return cell.toUpperCase();
}
export function offsetCell(
  cell: string,
  delta: { readonly dc: number; readonly dr: number },
  steps = 1
): string | null {
  const at = CELL_COORDS.get(cell);
  if (at === undefined) return null;
  const column = at.column + delta.dc * steps;
  const row = at.row + delta.dr * steps;
  return column >= 0 && column < BOARD_SIZE && row >= 0 && row < BOARD_SIZE
    ? (CELLS[row * BOARD_SIZE + column] ?? null)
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
  return present(SHIP_LENGTH.get(id), 'SHIP_LENGTH.get(id)');
}
const SHIP_ID_NAMES: readonly string[] = SHIP_IDS;
export function isShipId(value: string): value is ShipId {
  return SHIP_ID_NAMES.includes(value);
}
