import { isSquare } from '@pkgs/chess-board-core-shared-ts/geometry';
import type { Square } from '@pkgs/chess-board-core-shared-ts/types';

export type UciSquares = { readonly from: Square; readonly to: Square };

export function checkedSquare(text: string, uci: string): Square {
  if (!isSquare(text)) throw new Error(`invalid square ${text} in uci: ${uci}`);
  return text;
}

export function squaresOfUci(uci: string): UciSquares {
  const t = uci.trim().toLowerCase();
  if (t.length < 4) throw new Error(`invalid uci: ${uci}`);
  return {
    from: checkedSquare(t.slice(0, 2), uci),
    to: checkedSquare(t.slice(2, 4), uci),
  };
}
