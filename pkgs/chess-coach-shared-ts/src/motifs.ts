import type { Chess, Move, PieceSymbol, Square } from 'chess.js';
import { isPassedPawn, pawnsOnFile } from './army';
import {
  fileOf,
  other,
  PIECE_WORTH,
  type PieceOn,
  passed,
  piecesOn,
  rankFor,
  squareAt,
} from './board-view';
import { metAlong, slides, takeable } from './sight';

export type Target = { readonly piece: PieceSymbol; readonly square: Square };

export type Motif =
  | {
      readonly kind: 'forks';
      readonly by: PieceSymbol;
      readonly square: Square;
      readonly targets: readonly Target[];
    }
  | {
      readonly kind: 'pins' | 'skewers';
      readonly piece: PieceSymbol;
      readonly square: Square;
      readonly behind: PieceSymbol;
    }
  | { readonly kind: 'double check' | 'discovers check' }
  | { readonly kind: 'passed pawn' | 'outpost'; readonly square: Square }
  | { readonly kind: 'open file'; readonly file: string }
  | { readonly kind: 'seventh rank' };

type Played = {
  readonly before: Chess;
  readonly after: Chess;
  readonly move: Move;
};

function reachedBy(after: Chess, square: Square): ReadonlySet<string> {
  const turned = passed(after.fen());
  if (turned !== null)
    return new Set(
      turned
        .moves({ square, verbose: true })
        .filter((move) => move.isCapture())
        .map((move) => move.to)
    );
  const color = after.get(square)?.color;
  return new Set(
    color === undefined
      ? []
      : piecesOn(after)
          .filter(
            (found) =>
              found.color !== color &&
              after.attackers(found.square, color).includes(square)
          )
          .map((found) => found.square)
  );
}

function worthForking(after: Chess, by: PieceSymbol, target: PieceOn): boolean {
  if (target.piece === 'k') return true;
  if (target.piece === 'p') return false;
  return (
    PIECE_WORTH[target.piece] > PIECE_WORTH[by] ||
    after.attackers(target.square, target.color).length === 0
  );
}

export function forkBy(
  after: Chess,
  square: Square
): Extract<Motif, { kind: 'forks' }> | null {
  const by = after.get(square);
  if (by === undefined || by.type === 'k' || takeable(after, square))
    return null;
  const reached = reachedBy(after, square);
  const targets = piecesOn(after)
    .filter(
      (found) =>
        found.color !== by.color &&
        (found.piece === 'k'
          ? after.attackers(found.square, by.color).includes(square)
          : reached.has(found.square)) &&
        worthForking(after, by.type, found)
    )
    .map(({ piece, square: at }) => ({ piece, square: at }))
    .sort((a, b) => PIECE_WORTH[b.piece] - PIECE_WORTH[a.piece]);
  return targets.length < 2
    ? null
    : { kind: 'forks', by: by.type, square, targets };
}

function lineMotif(
  by: PieceSymbol,
  front: PieceOn,
  back: PieceOn
): 'pins' | 'skewers' | null {
  if (back.piece === 'k') return front.piece === 'p' ? null : 'pins';
  const worth = PIECE_WORTH;
  if (worth[front.piece] > worth[back.piece])
    return worth[front.piece] > worth[by] && worth[back.piece] >= 3
      ? 'skewers'
      : null;
  const pinned = front.piece !== 'p' && worth[back.piece] > worth[front.piece];
  return pinned && worth[back.piece] > worth[by] ? 'pins' : null;
}

function* linesFrom(
  chess: Chess,
  square: Square
): Generator<Extract<Motif, { kind: 'pins' | 'skewers' }>> {
  const by = chess.get(square);
  if (by === undefined) return;
  for (const step of slides(by.type)) {
    const [front, back] = metAlong(chess, square, step);
    if (front === undefined || back === undefined) continue;
    if (front.color === by.color || back.color === by.color) continue;
    const kind = lineMotif(by.type, front, back);
    if (kind !== null)
      yield {
        kind,
        piece: front.piece,
        square: front.square,
        behind: back.piece,
      };
  }
}

function lineBy({ before, after, move }: Played): Motif | null {
  if (takeable(after, move.to)) return null;
  const standing = new Set(
    [...linesFrom(before, move.from)].map(({ square }) => square)
  );
  for (const line of linesFrom(after, move.to))
    if (!standing.has(line.square)) return line;
  return null;
}

function checkMotif({ after, move }: Played): Motif | null {
  if (!after.inCheck() || move.isKingsideCastle() || move.isQueensideCastle())
    return null;
  const king = after.findPiece({ type: 'k', color: after.turn() })[0];
  if (king === undefined) return null;
  const from = after.attackers(king, move.color);
  if (from.length > 1) return { kind: 'double check' };
  return from.includes(move.to) ? null : { kind: 'discovers check' };
}

function passedPawnBy({ before, after, move }: Played): Motif | null {
  if (move.piece !== 'p' || move.promotion !== undefined) return null;
  if (rankFor(move.color, move.to) < 5) return null;
  const was = isPassedPawn(before, move.color, move.from);
  return !was && isPassedPawn(after, move.color, move.to)
    ? { kind: 'passed pawn', square: move.to }
    : null;
}

function isOpenFile(chess: Chess, file: number): boolean {
  return (
    pawnsOnFile(chess, 'w', file) === 0 && pawnsOnFile(chess, 'b', file) === 0
  );
}

function openFileBy({ before, after, move }: Played): Motif | null {
  if (move.piece !== 'r' || move.captured !== undefined) return null;
  const file = fileOf(move.to);
  if (isOpenFile(before, fileOf(move.from)) || !isOpenFile(after, file))
    return null;
  return { kind: 'open file', file: move.to.charAt(0) };
}

function seventhRankBy({ after, move }: Played): Motif | null {
  if (move.piece !== 'r' || rankFor(move.color, move.to) !== 7) return null;
  if (rankFor(move.color, move.from) === 7) return null;
  const king = after.findPiece({ type: 'k', color: other(move.color) })[0];
  return king !== undefined && rankFor(move.color, king) === 8
    ? { kind: 'seventh rank' }
    : null;
}

function chasedByPawn(chess: Chess, move: Move): boolean {
  return piecesOn(chess).some(
    ({ piece, color, square }) =>
      piece === 'p' &&
      color !== move.color &&
      Math.abs(fileOf(square) - fileOf(move.to)) === 1 &&
      rankFor(move.color, square) > rankFor(move.color, move.to)
  );
}

function heldByPawn(chess: Chess, move: Move): boolean {
  const behind = Number(move.to[1]) + (move.color === 'w' ? -1 : 1);
  return [-1, 1].some((side) => {
    const square = squareAt(fileOf(move.to) + side, behind);
    const found = square === null ? undefined : chess.get(square);
    return found?.type === 'p' && found.color === move.color;
  });
}

function outpostBy({ after, move }: Played): Motif | null {
  const rank = rankFor(move.color, move.to);
  if (move.piece !== 'n' || rank < 4 || rank > 6) return null;
  return heldByPawn(after, move) && !chasedByPawn(after, move)
    ? { kind: 'outpost', square: move.to }
    : null;
}

export function motifsOf(played: Played): readonly Motif[] {
  return [
    checkMotif(played),
    forkBy(played.after, played.move.to),
    lineBy(played),
    seventhRankBy(played),
    passedPawnBy(played),
    outpostBy(played),
    openFileBy(played),
  ].filter((motif) => motif !== null);
}
