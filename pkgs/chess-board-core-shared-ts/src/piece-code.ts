import type { PieceCode, PieceColor } from './types';

export function pieceCode(color: PieceColor, type: string): PieceCode | null {
  if (
    type !== 'p' &&
    type !== 'n' &&
    type !== 'b' &&
    type !== 'r' &&
    type !== 'q' &&
    type !== 'k'
  ) {
    return null;
  }
  return `${color}${type}`;
}
