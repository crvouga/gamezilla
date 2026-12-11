import { hangingPieces } from '@pkgs/chess-rules-shared-ts/tactics';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { PIECE_WORTH, passed } from './board-view';

export type Threat =
  | { readonly kind: 'mate' }
  | {
      readonly kind: 'loose' | 'outgunned';
      readonly piece: PieceSymbol;
      readonly square: Square;
      readonly by: PieceSymbol;
    };

function costliest<T extends { readonly piece: PieceSymbol }>(
  found: readonly T[]
): T | null {
  return found.reduce<T | null>(
    (worst, next) =>
      worst === null || PIECE_WORTH[next.piece] > PIECE_WORTH[worst.piece]
        ? next
        : worst,
    null
  );
}

function pieceAt(chess: Chess, uci: string): PieceSymbol {
  const from = chess.moves({ verbose: true }).find((move) => move.lan === uci);
  return from?.piece ?? 'p';
}

export function threatTo(fen: string): Threat | null {
  const theirs = passed(fen);
  if (theirs === null) return null;
  const moves = theirs.moves({ verbose: true });
  if (moves.some((move) => move.san.endsWith('#'))) return { kind: 'mate' };
  const loose = hangingPieces(theirs.fen())
    .filter(({ piece }) => piece !== 'p')
    .map(({ piece, square, capture }) => ({
      kind: 'loose' as const,
      piece,
      square,
      by: pieceAt(theirs, capture),
    }));
  const outgunned = moves.flatMap((move) =>
    move.captured !== undefined &&
    PIECE_WORTH[move.captured] - PIECE_WORTH[move.piece] >= 2
      ? [
          {
            kind: 'outgunned' as const,
            piece: move.captured,
            square: move.to,
            by: move.piece,
          },
        ]
      : []
  );
  return costliest<Exclude<Threat, { kind: 'mate' }>>([...loose, ...outgunned]);
}

export function mateIsOn(fen: string): boolean {
  return new Chess(fen).moves().some((san) => san.endsWith('#'));
}
