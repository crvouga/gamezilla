import { validateFen } from 'chess.js';

export type Color = 'w' | 'b';

export type FenFields = {
  readonly placement: string;
  readonly sideToMove: Color;
  readonly castling: string;
  readonly enPassant: string;
  readonly halfmoveClock: number;
  readonly fullmoveNumber: number;
};

export type FenField =
  | 'fieldCount'
  | 'placement'
  | 'sideToMove'
  | 'castling'
  | 'enPassant'
  | 'halfmoveClock'
  | 'fullmoveNumber'
  | 'position';

export type FenError = { readonly field: FenField; readonly message: string };

export type FenParseResult =
  | { readonly ok: true; readonly fields: FenFields }
  | { readonly ok: false; readonly error: FenError };

const PIECE_RE = /^[pnbrqkPNBRQK]$/;
const CASTLING_RE = /^(-|K?Q?k?q?)$/;
const EN_PASSANT_RE = /^(-|[a-h][36])$/;
const COUNTER_RE = /^\d+$/;

function fail(field: FenField, message: string): FenParseResult {
  return { ok: false, error: { field, message } };
}

function placementError(placement: string): string | null {
  const ranks = placement.split('/');
  if (ranks.length !== 8) {
    return `expected 8 ranks separated by '/', got ${ranks.length}`;
  }
  for (const [index, rank] of ranks.entries()) {
    let files = 0;
    for (const ch of rank) {
      if (ch >= '1' && ch <= '8') files += Number(ch);
      else if (PIECE_RE.test(ch)) files += 1;
      else return `rank ${8 - index} has invalid character '${ch}'`;
    }
    if (files !== 8) {
      return `rank ${8 - index} covers ${files} files, expected 8`;
    }
  }
  return null;
}

function placementStructuralError(placement: string): FenError | null {
  const problem = placementError(placement);
  return problem === null ? null : { field: 'placement', message: problem };
}

function sideError(side: string | undefined): FenError | null {
  if (side === 'w' || side === 'b') return null;
  return {
    field: 'sideToMove',
    message: `expected 'w' or 'b', got '${side}'`,
  };
}

function castlingError(castling: string | undefined): FenError | null {
  if (castling !== undefined && castling !== '' && CASTLING_RE.test(castling))
    return null;
  return {
    field: 'castling',
    message: `expected '-' or a subset of 'KQkq' in order, got '${castling}'`,
  };
}

function enPassantError(
  side: string | undefined,
  ep: string | undefined
): FenError | null {
  if (ep === undefined || !EN_PASSANT_RE.test(ep)) {
    return {
      field: 'enPassant',
      message: `expected '-' or a rank-3/6 square, got '${ep}'`,
    };
  }
  if (ep === '-' || (side === 'w') === (ep[1] === '6')) return null;
  return {
    field: 'enPassant',
    message: `en-passant square ${ep} does not match side to move '${side}'`,
  };
}

function halfmoveError(half: string | undefined): FenError | null {
  if (half !== undefined && COUNTER_RE.test(half)) return null;
  return {
    field: 'halfmoveClock',
    message: `expected a non-negative integer, got '${half}'`,
  };
}

function fullmoveError(full: string | undefined): FenError | null {
  if (full !== undefined && COUNTER_RE.test(full) && Number(full) >= 1)
    return null;
  return {
    field: 'fullmoveNumber',
    message: `expected a positive integer, got '${full}'`,
  };
}

function structuralError(parts: readonly string[]): FenError | null {
  const [placement, side, castling, ep, half, full] = parts;
  return (
    placementStructuralError(placement ?? '') ??
    sideError(side) ??
    castlingError(castling) ??
    enPassantError(side, ep) ??
    halfmoveError(half) ??
    fullmoveError(full)
  );
}

export function parseFen(fen: string): FenParseResult {
  const parts = fen.trim().split(/\s+/);
  if (parts.length !== 6) {
    return fail(
      'fieldCount',
      `expected 6 space-separated fields, got ${parts.length}`
    );
  }
  const structural = structuralError(parts);
  if (structural !== null) return { ok: false, error: structural };
  const semantic = validateFen(parts.join(' '));
  if (!semantic.ok)
    return fail('position', semantic.error ?? 'illegal position');
  const [placement, side, castling, enPassant, half, full] = parts;
  return {
    ok: true,
    fields: {
      placement: placement ?? '',
      sideToMove: side === 'b' ? 'b' : 'w',
      castling: castling ?? '',
      enPassant: enPassant ?? '',
      halfmoveClock: Number(half),
      fullmoveNumber: Number(full),
    },
  };
}

function pieceOn(placement: string, square: string): string | null {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  const row = placement.split('/')[8 - rank] ?? '';
  let col = 0;
  for (const ch of row) {
    if (ch >= '1' && ch <= '8') {
      col += Number(ch);
      continue;
    }
    if (col === file) return ch;
    col += 1;
  }
  return null;
}

const CASTLING_HOMES: Readonly<
  Record<string, { king: string; rook: string; k: string; r: string }>
> = {
  K: { king: 'e1', rook: 'h1', k: 'K', r: 'R' },
  Q: { king: 'e1', rook: 'a1', k: 'K', r: 'R' },
  k: { king: 'e8', rook: 'h8', k: 'k', r: 'r' },
  q: { king: 'e8', rook: 'a8', k: 'k', r: 'r' },
};

function castlingConsistencyError(fields: FenFields): FenError | null {
  if (fields.castling === '-') return null;
  for (const right of fields.castling) {
    const home = CASTLING_HOMES[right];
    if (home === undefined) continue;
    if (
      pieceOn(fields.placement, home.king) !== home.k ||
      pieceOn(fields.placement, home.rook) !== home.r
    ) {
      return {
        field: 'castling',
        message: `castling right '${right}' needs ${home.k} on ${home.king} and ${home.r} on ${home.rook}`,
      };
    }
  }
  return null;
}

function enPassantConsistencyError(fields: FenFields): FenError | null {
  const ep = fields.enPassant;
  if (ep === '-') return null;
  const file = ep[0] ?? '';
  const white = fields.sideToMove === 'w';
  const pawnSquare = `${file}${white ? 5 : 4}`;
  const originSquare = `${file}${white ? 7 : 2}`;
  if (pieceOn(fields.placement, pawnSquare) !== (white ? 'p' : 'P')) {
    return {
      field: 'enPassant',
      message: `en-passant square ${ep} has no double-pushed pawn on ${pawnSquare}`,
    };
  }
  if (
    pieceOn(fields.placement, ep) !== null ||
    pieceOn(fields.placement, originSquare) !== null
  ) {
    return {
      field: 'enPassant',
      message: `en-passant square ${ep} or ${originSquare} is occupied`,
    };
  }
  return null;
}

export function fenConsistencyError(fields: FenFields): FenError | null {
  return castlingConsistencyError(fields) ?? enPassantConsistencyError(fields);
}

export function serializeFen(fields: FenFields): string {
  return [
    fields.placement,
    fields.sideToMove,
    fields.castling,
    fields.enPassant,
    String(fields.halfmoveClock),
    String(fields.fullmoveNumber),
  ].join(' ');
}

export function sideToMoveOf(fen: string): Color {
  const parts = fen.trim().split(/\s+/);
  return parts[1] === 'b' ? 'b' : 'w';
}

export function positionPartOf(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 4).join(' ');
}

export function isSamePosition(a: string, b: string): boolean {
  return positionPartOf(a) === positionPartOf(b);
}

export const START_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
