import type { Chess } from 'chess.js';

import { fileAt, rankAt, squareOf } from './geometry';
import type { Square } from './types';

export type Destination = {
  readonly to: Square;
  readonly capture: boolean;
  readonly promotion: boolean;
  readonly castle: 'k' | 'q' | null;
};

type InternalMove = {
  readonly from: number;
  readonly to: number;
  readonly flags: number;
};

type InternalGenerator = (options: {
  readonly square?: string;
  readonly legal: boolean;
}) => readonly InternalMove[];

const PROMOTION = 16;
const CAPTURE = 2 | 8;
const KSIDE_CASTLE = 32;
const QSIDE_CASTLE = 64;

function algebraic(square: number): Square {
  return squareOf(fileAt(square & 0xf), rankAt(7 - (square >> 4)));
}

function castleOf(flags: number): 'k' | 'q' | null {
  if ((flags & KSIDE_CASTLE) !== 0) return 'k';
  if ((flags & QSIDE_CASTLE) !== 0) return 'q';
  return null;
}

function internalGenerator(chess: Chess): InternalGenerator | null {
  const generate: unknown = Reflect.get(chess, '_moves');
  if (typeof generate !== 'function') return null;
  return (options) => generate.call(chess, options);
}

export function hasFastDestinations(chess: Chess): boolean {
  return internalGenerator(chess) !== null;
}

function collapse(moves: Iterable<Destination>): readonly Destination[] {
  const out: Destination[] = [];
  const seen = new Set<Square>();
  for (const m of moves) {
    if (seen.has(m.to)) continue;
    seen.add(m.to);
    out.push(m);
  }
  return out;
}

export function destinationsFromInternals(
  chess: Chess,
  from: Square
): readonly Destination[] | null {
  const generate = internalGenerator(chess);
  if (generate === null) return null;
  return collapse(
    generate({ square: from, legal: true }).map((m) => ({
      to: algebraic(m.to),
      capture: (m.flags & CAPTURE) !== 0,
      promotion: (m.flags & PROMOTION) !== 0,
      castle: castleOf(m.flags),
    }))
  );
}

export function destinationsFromPublicApi(
  chess: Chess,
  from: Square
): readonly Destination[] {
  return collapse(
    chess.moves({ square: from, verbose: true }).map((m) => ({
      to: m.to,
      capture: m.isCapture() || m.isEnPassant(),
      promotion: m.promotion !== undefined,
      castle: m.isKingsideCastle() ? 'k' : m.isQueensideCastle() ? 'q' : null,
    }))
  );
}

export function destinationsFrom(
  chess: Chess,
  from: Square
): readonly Destination[] {
  return (
    destinationsFromInternals(chess, from) ??
    destinationsFromPublicApi(chess, from)
  );
}

export function allDestinationsFrom(
  chess: Chess
): ReadonlyMap<Square, readonly Destination[]> {
  const generate = internalGenerator(chess);
  const moves =
    generate !== null
      ? generate({ legal: true }).map((m) => ({
          from: algebraic(m.from),
          to: algebraic(m.to),
          capture: (m.flags & CAPTURE) !== 0,
          promotion: (m.flags & PROMOTION) !== 0,
          castle: castleOf(m.flags),
        }))
      : chess.moves({ verbose: true }).map((m) => ({
          from: m.from,
          to: m.to,
          capture: m.isCapture() || m.isEnPassant(),
          promotion: m.promotion !== undefined,
          castle: m.isKingsideCastle()
            ? ('k' as const)
            : m.isQueensideCastle()
              ? ('q' as const)
              : null,
        }));
  const grouped = new Map<Square, Destination[]>();
  for (const move of moves) {
    const group = grouped.get(move.from) ?? [];
    if (!group.some((d) => d.to === move.to))
      group.push({
        to: move.to,
        capture: move.capture,
        promotion: move.promotion,
        castle: move.castle,
      });
    grouped.set(move.from, group);
  }
  return grouped;
}
