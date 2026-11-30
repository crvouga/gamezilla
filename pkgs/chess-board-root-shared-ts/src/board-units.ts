import { squareToXY } from '@pkgs/chess-board-core-shared-ts/geometry';
import type {
  BoardOrientation,
  Square,
} from '@pkgs/chess-board-core-shared-ts/types';

export const BOARD_UNITS = 800;
export const CELL_UNITS = BOARD_UNITS / 8;
export const BOARD_VIEW_BOX = `0 0 ${BOARD_UNITS} ${BOARD_UNITS}`;

export function squareOrigin(
  square: Square,
  orientation: BoardOrientation
): { x: number; y: number } {
  const { x, y } = squareToXY(square, BOARD_UNITS, orientation);
  return { x, y };
}

export function displayCell(
  square: Square,
  orientation: BoardOrientation
): { col: number; row: number } {
  const { x, y } = squareToXY(square, 8, orientation);
  return { col: x, row: y };
}

export function cellTransform(
  square: Square,
  orientation: BoardOrientation
): string {
  const { col, row } = displayCell(square, orientation);
  return `translate(${col * 12.5}cqw, ${row * 12.5}cqw)`;
}

export function fmtUnits(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}
