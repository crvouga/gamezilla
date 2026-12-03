import { sideToMoveOf } from '@pkgs/chess-rules-shared-ts/fen';
import { playUci } from '@pkgs/chess-rules-shared-ts/moves';
import { formatUci } from '@pkgs/chess-rules-shared-ts/uci';
import type { Chess } from 'chess.js';
import type { BoardOrientation, Move } from './types';

export function uciFromMove(
  m: Pick<Move, 'from' | 'to' | 'promotion'>
): string {
  return formatUci(m);
}

export function boardOrientationFromFen(fen: string): BoardOrientation {
  return sideToMoveOf(fen) === 'b' ? 'black' : 'white';
}

export function applyUci(chess: Chess, uci: string): boolean {
  return playUci(chess, uci) !== null;
}
