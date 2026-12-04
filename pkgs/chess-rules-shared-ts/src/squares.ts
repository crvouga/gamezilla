import type { Square } from 'chess.js';

const SQUARE_RE = /^[a-h][1-8]$/;

export function isSquare(value: string): value is Square {
  return SQUARE_RE.test(value);
}
