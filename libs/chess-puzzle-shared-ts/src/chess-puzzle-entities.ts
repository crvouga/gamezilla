import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';
import { compareCodeUnit } from './code-unit-order';

export const CHESS_PUZZLE_ENTITY_TYPE = 'chess.puzzle';

function readString(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function readTrimmedNullableString(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}

function readNonNegativeInteger(v: unknown): number {
  if (typeof v === 'number' && Number.isInteger(v) && v >= 0) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number.parseInt(v, 10);
    if (Number.isInteger(n) && n >= 0) return n;
  }
  return 0;
}

function readInteger(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number.parseInt(v, 10);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

function readStringArray(v: unknown): string[] {
  if (Array.isArray(v)) {
    const out = v
      .filter((x): x is string => typeof x === 'string')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    return [...new Set(out)].sort(compareCodeUnit);
  }
  if (typeof v !== 'string') return [];
  const parts = v
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return [...new Set(parts)].sort(compareCodeUnit);
}

const chessPuzzleNs = createAttrNamespace('chess', 'puzzle');

export const ChessPuzzleAttr = {
  id: chessPuzzleNs.text('id', readString).indexed({ unique: true }),
  fen: chessPuzzleNs.text('fen', readString),
  moves: chessPuzzleNs.text('moves', readString),
  rating: chessPuzzleNs.integer('rating', readNonNegativeInteger).indexed({
    sortable: true,
  }),
  ratingDeviation: chessPuzzleNs.integer(
    'rating-deviation',
    readNonNegativeInteger
  ),
  popularity: chessPuzzleNs.integer('popularity', readInteger).indexed({
    sortable: true,
  }),
  nbPlays: chessPuzzleNs.integer('nb-plays', readNonNegativeInteger),
  themes: chessPuzzleNs.array('themes', readStringArray),
  gameUrl: chessPuzzleNs.urlOrNull('game-url', readTrimmedNullableString),
  openingTags: chessPuzzleNs.array('opening-tags', readStringArray),
} as const;
