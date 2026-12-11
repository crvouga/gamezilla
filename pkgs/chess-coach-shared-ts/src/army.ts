import type { Chess, Color, Square } from 'chess.js';
import {
  fileOf,
  other,
  PIECE_WORTH,
  type PieceOn,
  piecesOn,
  rankFor,
} from './board-view';

function pawnsOf(chess: Chess, color: Color): readonly PieceOn[] {
  return piecesOn(chess).filter(
    (found) => found.piece === 'p' && found.color === color
  );
}

export function pawnsOnFile(chess: Chess, color: Color, file: number): number {
  return pawnsOf(chess, color).filter(({ square }) => fileOf(square) === file)
    .length;
}

export function isPassedPawn(
  chess: Chess,
  color: Color,
  square: Square
): boolean {
  return !pawnsOf(chess, other(color)).some(
    (pawn) =>
      Math.abs(fileOf(pawn.square) - fileOf(square)) <= 1 &&
      rankFor(color, pawn.square) > rankFor(color, square)
  );
}

export function passedPawns(chess: Chess, color: Color): readonly Square[] {
  return pawnsOf(chess, color)
    .map(({ square }) => square)
    .filter((square) => isPassedPawn(chess, color, square))
    .sort((a, b) => rankFor(color, b) - rankFor(color, a));
}

export function isolatedPawns(chess: Chess, color: Color): readonly Square[] {
  return pawnsOf(chess, color)
    .map(({ square }) => square)
    .filter(
      (square) =>
        pawnsOnFile(chess, color, fileOf(square) - 1) +
          pawnsOnFile(chess, color, fileOf(square) + 1) ===
        0
    );
}

const HOME: Readonly<Record<'n' | 'b', string>> = { n: 'bg', b: 'cf' };

export function minorsAtHome(chess: Chess, color: Color): readonly PieceOn[] {
  return piecesOn(chess).filter(
    ({ piece, color: whose, square }) =>
      whose === color &&
      (piece === 'n' || piece === 'b') &&
      rankFor(color, square) === 1 &&
      HOME[piece].includes(square.charAt(0))
  );
}

export function mayCastle(chess: Chess, color: Color): boolean {
  const rights = chess.getCastlingRights(color);
  return rights.k || rights.q;
}

export function piecesWorth(chess: Chess, color: Color): number {
  return piecesOn(chess)
    .filter(
      ({ piece, color: whose }) => whose === color && !'pk'.includes(piece)
    )
    .reduce((sum, { piece }) => sum + PIECE_WORTH[piece], 0);
}

export function materialOf(chess: Chess, color: Color): number {
  return piecesWorth(chess, color) + pawnsOf(chess, color).length;
}
