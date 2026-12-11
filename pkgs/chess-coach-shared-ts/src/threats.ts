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

type Attack = Exclude<Threat, { kind: 'mate' }> & { readonly from: Square };

function attackOf(
  chess: Chess,
  uci: string,
  at: Pick<Attack, 'piece' | 'square'>
): Attack | null {
  const move = chess.moves({ verbose: true }).find(({ lan }) => lan === uci);
  return move === undefined
    ? null
    : { kind: 'loose', ...at, by: move.piece, from: move.from };
}

function answered(position: Chess, { by, from }: Attack): boolean {
  return position
    .moves({ verbose: true })
    .some(
      (move) =>
        move.to === from &&
        (PIECE_WORTH[move.piece] <= PIECE_WORTH[by] ||
          position.attackers(from, move.color === 'w' ? 'b' : 'w').length === 0)
    );
}

export function threatTo(fen: string): Threat | null {
  const theirs = passed(fen);
  if (theirs === null) return null;
  const moves = theirs.moves({ verbose: true });
  if (moves.some((move) => move.san.endsWith('#'))) return { kind: 'mate' };
  const loose = hangingPieces(theirs.fen())
    .filter(({ piece }) => piece !== 'p')
    .flatMap(
      ({ piece, square, capture }) =>
        attackOf(theirs, capture, { piece, square }) ?? []
    );
  const outgunned = moves.flatMap((move) =>
    move.captured !== undefined &&
    PIECE_WORTH[move.captured] - PIECE_WORTH[move.piece] >= 2
      ? [
          {
            kind: 'outgunned' as const,
            piece: move.captured,
            square: move.to,
            by: move.piece,
            from: move.from,
          },
        ]
      : []
  );
  const position = new Chess(fen);
  return costliest<Attack>(
    [...loose, ...outgunned].filter((attack) => !answered(position, attack))
  );
}

export function mateIsOn(fen: string): boolean {
  return new Chess(fen).moves().some((san) => san.endsWith('#'));
}
