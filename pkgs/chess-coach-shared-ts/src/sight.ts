import type { Chess, PieceSymbol, Square } from 'chess.js';
import { fileOf, type PieceOn, squareAt } from './board-view';

export function takeable(chess: Chess, square: Square): boolean {
  return chess
    .moves({ verbose: true })
    .some((reply) => reply.to === square && reply.isCapture());
}

type Step = readonly [file: number, rank: number];

const STRAIGHT: readonly Step[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const DIAGONAL: readonly Step[] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export function slides(piece: PieceSymbol): readonly Step[] {
  if (piece === 'q') return [...STRAIGHT, ...DIAGONAL];
  if (piece === 'r') return STRAIGHT;
  return piece === 'b' ? DIAGONAL : [];
}

export function metAlong(
  chess: Chess,
  from: Square,
  [file, rank]: Step
): readonly PieceOn[] {
  const met: PieceOn[] = [];
  for (let step = 1; step < 8; step += 1) {
    const square = squareAt(
      fileOf(from) + file * step,
      Number(from[1]) + rank * step
    );
    if (square === null) return met;
    const found = chess.get(square);
    if (found !== undefined)
      met.push({ piece: found.type, color: found.color, square });
  }
  return met;
}
