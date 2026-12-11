import { at, BISHOP, KING, KNIGHT, PAWN, QUEEN, ROOK } from './engine-piece';
import type { EnginePosition } from './engine-position';

export const PIECE_WORTH = new Int16Array([0, 100, 320, 330, 500, 950, 0]);

const MIDDLE_WORTH = new Int16Array([0, 90, 320, 335, 500, 950, 0]);
const END_WORTH = new Int16Array([0, 112, 310, 330, 530, 970, 0]);
const PHASE_WEIGHT = new Int8Array([0, 0, 1, 1, 2, 4, 0]);
const FULL_PHASE = 24;
const TABLE = 128;

const PAWN_MARCH = [0, 0, 2, 8, 18, 34, 60, 0] as const;
const PAWN_RUN = [0, 0, 6, 14, 30, 58, 96, 0] as const;
const KING_HOME = [22, 32, 8, -8, -8, 4, 34, 22] as const;

type Placement = readonly [middle: number, end: number];

function central(file: number, rank: number): number {
  return Math.min(file, 7 - file) + Math.min(rank, 7 - rank);
}

function pawnPlace(file: number, rank: number): Placement {
  const centre = file === 3 || file === 4;
  const stake = centre ? ([0, -14, 6, 20, 24, 24, 24, 0][rank] ?? 0) : 0;
  return [(PAWN_MARCH[rank] ?? 0) + stake, PAWN_RUN[rank] ?? 0];
}

function kingPlace(file: number, rank: number): Placement {
  const middle = rank === 0 ? (KING_HOME[file] ?? 0) : -14 * rank;
  return [middle, central(file, rank) * 8 - 24];
}

const PLACES: Readonly<
  Record<number, (file: number, rank: number) => Placement>
> = {
  [PAWN]: pawnPlace,
  [KNIGHT]: (file, rank) => {
    const value = central(file, rank) * 9 - 28;
    return [value, value];
  },
  [BISHOP]: (file, rank) => {
    const value = central(file, rank) * 5 - 12 - (rank === 0 ? 8 : 0);
    return [value, value];
  },
  [ROOK]: (file, rank) => [
    (rank === 6 ? 16 : 0) + Math.min(file, 7 - file) * 3,
    rank === 6 ? 10 : 0,
  ],
  [QUEEN]: (file, rank) => [
    rank > 0 && rank < 3 ? 2 : -2,
    central(file, rank) * 4 - 8,
  ],
  [KING]: kingPlace,
};

type Phase = 0 | 1;

function placementTable(phase: Phase): Int16Array {
  const table = new Int16Array(7 * TABLE);
  const worth = phase === 0 ? MIDDLE_WORTH : END_WORTH;
  for (const [piece, place] of Object.entries(PLACES)) {
    const kind = Number(piece);
    for (let square = 0; square < TABLE; square++)
      table[kind * TABLE + square] =
        at(worth, kind) + place(square & 7, square >> 4)[phase];
  }
  return table;
}

const MIDDLE_TABLE = placementTable(0);
const END_TABLE = placementTable(1);

type Tally = {
  middle: number;
  end: number;
  phase: number;
  bishops: [white: number, black: number];
  readonly pawns: Int8Array;
};

function countPiece(tally: Tally, square: number, piece: number): void {
  const side = piece > 0 ? 1 : -1;
  const kind = piece * side;
  const seen = side === 1 ? square : square ^ 112;
  tally.middle += side * at(MIDDLE_TABLE, kind * TABLE + seen);
  tally.end += side * at(END_TABLE, kind * TABLE + seen);
  tally.phase += at(PHASE_WEIGHT, kind);
  if (kind === BISHOP) tally.bishops[side === 1 ? 0 : 1] += 1;
  if (kind === PAWN) {
    const row = side === 1 ? 0 : 10;
    const slot = row + (square & 7) + 1;
    tally.pawns[slot] = at(tally.pawns, slot) + 1;
  }
}

function pawnShape(pawns: Int8Array, row: number): number {
  let score = 0;
  for (let slot = row + 1; slot <= row + 8; slot++) {
    const count = at(pawns, slot);
    if (count === 0) continue;
    score -= (count - 1) * 14;
    if (at(pawns, slot - 1) + at(pawns, slot + 1) === 0) score -= 12;
  }
  return score;
}

function shelter(position: EnginePosition, side: number): number {
  const king = position.king(side);
  const rank = king >> 4;
  if (rank !== (side === 1 ? 0 : 7)) return 0;
  let score = 0;
  for (const step of [15, 16, 17])
    if (at(position.squares, king + step * side) === PAWN * side) score += 9;
  return score;
}

const BISHOP_PAIR = 30;
const TEMPO = 10;

export function evaluatePosition(position: EnginePosition): number {
  const tally: Tally = {
    middle: 0,
    end: 0,
    phase: 0,
    bishops: [0, 0],
    pawns: new Int8Array(20),
  };
  for (let square = 0; square < 120; square++) {
    const piece = at(position.squares, square);
    if (piece !== 0) countPiece(tally, square, piece);
  }
  const middle = tally.middle + shelter(position, 1) - shelter(position, -1);
  const phase = Math.min(tally.phase, FULL_PHASE);
  const blended = Math.round(
    (middle * phase + tally.end * (FULL_PHASE - phase)) / FULL_PHASE
  );
  const pairs =
    (tally.bishops[0] > 1 ? BISHOP_PAIR : 0) -
    (tally.bishops[1] > 1 ? BISHOP_PAIR : 0);
  const shape = pawnShape(tally.pawns, 0) - pawnShape(tally.pawns, 10);
  return (blended + pairs + shape) * position.side + TEMPO;
}
