import { fileOf, indexFromSquare, rankOf, squareOf } from './geometry';
import { inferLastMoveFromPositionDiff } from './infer-move';
import { pieceCode } from './piece-code';
import { positionsEqual } from './position';
import type { Move, PieceCode, PieceColor, Position, Square } from './types';

export type CaptureGhost = {
  readonly square: Square;
  readonly code: PieceCode;
};

export function captureVictimSquare(
  move: Pick<Move, 'from' | 'to' | 'enPassant'>
): Square {
  return move.enPassant
    ? squareOf(fileOf(move.to), rankOf(move.from))
    : move.to;
}

export function resolveCaptureMove(
  lastMove: Move | null,
  prev: Position,
  position: Position
): Move | null {
  if (lastMove?.captured !== undefined) return lastMove;
  const inferred = inferLastMoveFromPositionDiff(prev, position);
  if (inferred?.captured) return inferred;
  return null;
}

export function buildCaptureGhost(
  position: Position,
  captureMove: Move
): CaptureGhost | null {
  if (!captureMove.captured) return null;
  const victimSq = captureVictimSquare(captureMove);
  const attacker = position[indexFromSquare(captureMove.to)];
  if (!attacker) return null;
  const victimColor: PieceColor = attacker.color === 'w' ? 'b' : 'w';
  const code = pieceCode(victimColor, captureMove.captured);
  if (!code) return null;
  return { square: victimSq, code };
}

export function captureGhostForTransition(args: {
  prev: Position | null;
  position: Position;
  lastMove: Move | null;
  animations: boolean;
}): CaptureGhost | null {
  const { prev, position, lastMove, animations } = args;
  if (!animations || prev === null) return null;
  if (positionsEqual(prev, position)) return null;
  const move = resolveCaptureMove(lastMove, prev, position);
  if (move === null) return null;
  return buildCaptureGhost(position, move);
}
