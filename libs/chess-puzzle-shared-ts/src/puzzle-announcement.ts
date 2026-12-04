import type { HintStage } from '@libs/game-puzzle-shared-ts/hint-stage';
import type { SolveStatus } from '@libs/game-puzzle-shared-ts/solve-status';
import { isSquare } from '@pkgs/chess-board-core-shared-ts/geometry';
import type { PieceType } from '@pkgs/chess-board-core-shared-ts/types';
import { Chess } from 'chess.js';

export type PuzzleSide = 'white' | 'black';

const SPOKEN_PIECE: Record<PieceType, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export function spokenPiece(type: PieceType): string {
  return SPOKEN_PIECE[type];
}

export type PuzzleAnnouncementPart =
  | {
      readonly kind: 'opponentMove';
      readonly setup: boolean;
      readonly side: PuzzleSide;
      readonly from: string;
      readonly to: string;
    }
  | {
      readonly kind: 'solverMove';
      readonly side: PuzzleSide;
      readonly from: string;
      readonly to: string;
    }
  | { readonly kind: 'toMove'; readonly side: PuzzleSide }
  | {
      readonly kind: 'hint';
      readonly side: PuzzleSide;
      readonly piece: PieceType;
      readonly square: string;
    };

export type PuzzleAnnouncementInput = {
  readonly status: SolveStatus;
  readonly moves: string;
  readonly solveIdx: number;
  readonly solverSide: PuzzleSide;
  readonly hintStage: HintStage;
  readonly fen: string | null;
  readonly hintSquare: string | null;
};

function otherSide(side: PuzzleSide): PuzzleSide {
  return side === 'white' ? 'black' : 'white';
}

function lastMovePart(
  input: PuzzleAnnouncementInput
): PuzzleAnnouncementPart | null {
  const tokens = input.moves.trim().split(/\s+/).filter(Boolean);
  const index = input.solveIdx - 1;
  const uci = tokens[index];
  if (index < 0 || uci === undefined || uci.length < 4) return null;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  if (index % 2 === 0) {
    const side = otherSide(input.solverSide);
    return { kind: 'opponentMove', setup: index === 0, side, from, to };
  }
  return { kind: 'solverMove', side: input.solverSide, from, to };
}

function pieceOnSquare(
  fen: string,
  square: string
): ReturnType<Chess['get']> | null {
  if (!isSquare(square)) return null;
  try {
    return new Chess(fen).get(square);
  } catch {
    return null;
  }
}

function hintPart(
  input: PuzzleAnnouncementInput
): PuzzleAnnouncementPart | null {
  if (input.hintStage === 'none' || input.hintSquare === null) return null;
  if (input.fen === null || input.fen.length === 0) return null;
  const piece = pieceOnSquare(input.fen, input.hintSquare);
  if (!piece) return null;
  return {
    kind: 'hint',
    side: piece.color === 'w' ? 'white' : 'black',
    piece: piece.type,
    square: input.hintSquare,
  };
}

export function puzzleAnnouncement(
  input: PuzzleAnnouncementInput
): readonly PuzzleAnnouncementPart[] {
  if (input.status !== 'solving') return [];
  const parts: PuzzleAnnouncementPart[] = [];
  const last = lastMovePart(input);
  if (last !== null) parts.push(last);
  if (last === null || last.kind === 'opponentMove') {
    parts.push({ kind: 'toMove', side: input.solverSide });
  }
  const hint = hintPart(input);
  if (hint !== null) parts.push(hint);
  return parts;
}
