import { Chess, type Color, type Square } from 'chess.js';
import {
  isolatedPawns,
  materialOf,
  mayCastle,
  minorsAtHome,
  passedPawns,
  pawnsOnFile,
  piecesWorth,
} from './army';
import { fileOf, other, piecesOn, rankFor } from './board-view';

const FILES = 'abcdefgh';

export type GamePlan =
  | {
      readonly kind:
        | 'develop'
        | 'finish developing'
        | 'castle'
        | 'support queen'
        | 'simplify'
        | 'resist'
        | 'mate lone king'
        | 'king walk'
        | 'attack centre king'
        | 'look around';
    }
  | {
      readonly kind: 'push passed pawn' | 'stop passed pawn' | 'weak pawn';
      readonly square: Square;
    }
  | { readonly kind: 'open file'; readonly file: string };

const ENDGAME_WORTH = 10;
const OPENING_MOVES = 12;
const CLEAR_LEAD = 3;

type View = {
  readonly chess: Chess;
  readonly side: Color;
  readonly foe: Color;
  readonly move: number;
};

function kingOf(chess: Chess, color: Color): Square | undefined {
  return chess.findPiece({ type: 'k', color })[0];
}

function queenOut({ chess, side }: View): boolean {
  const queen = chess.findPiece({ type: 'q', color: side })[0];
  return queen !== undefined && queen !== (side === 'w' ? 'd1' : 'd8');
}

function inCentre(chess: Chess, color: Color): boolean {
  const king = kingOf(chess, color);
  return king !== undefined && 'de'.includes(king.charAt(0));
}

function openingPlan(view: View): GamePlan | null {
  const { chess, side, move } = view;
  if (move > OPENING_MOVES) return null;
  const waiting = minorsAtHome(chess, side).length;
  if (waiting >= 3)
    return { kind: queenOut(view) ? 'support queen' : 'develop' };
  if (inCentre(chess, side) && mayCastle(chess, side))
    return { kind: waiting > 0 ? 'finish developing' : 'castle' };
  return waiting > 0 ? { kind: 'finish developing' } : null;
}

function loneKing(chess: Chess, color: Color): boolean {
  return piecesOn(chess).every(
    (found) => found.color !== color || found.piece === 'k'
  );
}

function endgame({ chess }: View): boolean {
  return (
    piecesWorth(chess, 'w') <= ENDGAME_WORTH &&
    piecesWorth(chess, 'b') <= ENDGAME_WORTH
  );
}

function endgamePlan(view: View): GamePlan | null {
  const { chess, side, foe } = view;
  if (loneKing(chess, foe) && piecesWorth(chess, side) >= 5)
    return { kind: 'mate lone king' };
  if (!endgame(view)) return null;
  const [theirs] = passedPawns(chess, foe);
  if (theirs !== undefined && rankFor(foe, theirs) >= 5)
    return { kind: 'stop passed pawn', square: theirs };
  const [own] = passedPawns(chess, side);
  if (own !== undefined) return { kind: 'push passed pawn', square: own };
  return { kind: 'king walk' };
}

function unusedOpenFile({ chess, side }: View): string | null {
  const heavy = piecesOn(chess).filter(
    ({ piece, color }) => color === side && 'rq'.includes(piece)
  );
  if (!heavy.some(({ piece }) => piece === 'r')) return null;
  const open = [...FILES].find((_, file) => {
    const pawns = pawnsOnFile(chess, 'w', file) + pawnsOnFile(chess, 'b', file);
    return pawns === 0 && !heavy.some(({ square }) => fileOf(square) === file);
  });
  return open ?? null;
}

function middlegamePlan(view: View): GamePlan {
  const { chess, side, foe } = view;
  if (inCentre(chess, foe) && chess.findPiece({ type: 'q', color: side })[0])
    return { kind: 'attack centre king' };
  const file = unusedOpenFile(view);
  if (file !== null) return { kind: 'open file', file };
  const weak = isolatedPawns(chess, foe).find(
    (square) => rankFor(foe, square) < 6
  );
  return weak === undefined
    ? { kind: 'look around' }
    : { kind: 'weak pawn', square: weak };
}

export function planFor(fen: string, side: Color): GamePlan {
  const chess = new Chess(fen);
  const view = { chess, side, foe: other(side), move: chess.moveNumber() };
  const opening = openingPlan(view);
  if (opening !== null) return opening;
  const ending = endgamePlan(view);
  if (ending?.kind === 'mate lone king') return ending;
  const lead = materialOf(chess, side) - materialOf(chess, view.foe);
  if (lead >= CLEAR_LEAD && !endgame(view)) return { kind: 'simplify' };
  if (lead <= -CLEAR_LEAD) return { kind: 'resist' };
  return ending ?? middlegamePlan(view);
}
