export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

type Numbers = Int8Array | Int16Array | Int32Array;

export function at(values: Numbers, index: number): number {
  return values[index] ?? 0;
}

const KNIGHT_STEPS = [33, 31, 18, 14, -33, -31, -18, -14] as const;
const KING_STEPS = [1, -1, 16, -16, 17, 15, -17, -15] as const;
const DIAGONALS = [17, 15, -17, -15] as const;
const STRAIGHTS = [1, -1, 16, -16] as const;

export const STEPS = {
  knight: KNIGHT_STEPS,
  king: KING_STEPS,
  diagonal: DIAGONALS,
  straight: STRAIGHTS,
} as const;
