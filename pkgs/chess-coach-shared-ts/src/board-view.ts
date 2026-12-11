import { parseFen } from '@pkgs/chess-rules-shared-ts/fen';
import { isSquare } from '@pkgs/chess-rules-shared-ts/squares';
import {
  Chess,
  type Color,
  type Move,
  type PieceSymbol,
  type Square,
} from 'chess.js';

export type PieceOn = {
  readonly piece: PieceSymbol;
  readonly color: Color;
  readonly square: Square;
};

export const PIECE_WORTH: Readonly<Record<PieceSymbol, number>> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

const FILES = 'abcdefgh';

export function other(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export function piecesOn(chess: Chess): readonly PieceOn[] {
  return chess
    .board()
    .flat()
    .flatMap((found) =>
      found === null
        ? []
        : [{ piece: found.type, color: found.color, square: found.square }]
    );
}

export function fileOf(square: Square): number {
  return FILES.indexOf(square.charAt(0));
}

export function rankFor(color: Color, square: Square): number {
  const rank = Number(square[1]);
  return color === 'w' ? rank : 9 - rank;
}

export function squareAt(file: number, rank: number): Square | null {
  const square = `${FILES[file] ?? ''}${rank}`;
  return isSquare(square) ? square : null;
}

export function passed(fen: string): Chess | null {
  if (!parseFen(fen).ok || new Chess(fen).inCheck()) return null;
  const [board = '', turn = 'w', castling = '-'] = fen.split(' ');
  return new Chess(`${board} ${turn === 'w' ? 'b' : 'w'} ${castling} - 0 1`);
}

export function playedOn(
  fen: string,
  uci: string
): { readonly chess: Chess; readonly move: Move } | null {
  try {
    const chess = new Chess(fen);
    const move = chess.move(uci);
    return { chess, move };
  } catch {
    return null;
  }
}
