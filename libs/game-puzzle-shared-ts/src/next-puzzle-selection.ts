import type { Sql, SqlFragment } from '@pkgs/sql-root-shared-ts/sql';
import sql, { empty, join } from '@pkgs/sql-root-shared-ts/sql';

import type { PuzzleFeedHistoryFilter } from './feed-config';
import { PUZZLE_RATING_BAND_SIZE } from './feed-config';
import { PUZZLE_INTERACTION_KIND } from './interaction-entities';
import { puzzleNamespaceCondition } from './puzzle-namespace';
import {
  PUZZLE_RATING_DEFAULT,
  PUZZLE_RATING_DEFAULT_RD,
  PUZZLE_RATING_RD_MIN,
} from './rating';

export const PUZZLE_NEXT_MAX_BAND = PUZZLE_RATING_BAND_SIZE;

export const PUZZLE_WINDOW_HALF_MIN = 100;
export const PUZZLE_WINDOW_HALF_MAX = 200;

export function puzzleSelectionHalfWindow(ratingDeviation: number): number {
  if (!Number.isFinite(ratingDeviation)) return PUZZLE_WINDOW_HALF_MAX;
  const span = PUZZLE_RATING_DEFAULT_RD - PUZZLE_RATING_RD_MIN;
  const over = Math.min(
    Math.max(ratingDeviation - PUZZLE_RATING_RD_MIN, 0),
    span
  );
  return Math.round(
    PUZZLE_WINDOW_HALF_MIN +
      (PUZZLE_WINDOW_HALF_MAX - PUZZLE_WINDOW_HALF_MIN) * (over / span)
  );
}

export const PUZZLE_MIN_POPULARITY = 50;
export const PUZZLE_MIN_PLAYS = 5;
export const PUZZLE_CANDIDATE_LIMIT = 50;
export const PUZZLE_CANDIDATE_MAX_OFFSET = 150;

export function hashSeed(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export type PuzzleCandidateRow = {
  readonly id: string;
  readonly rating: number;
};

export type BuildPuzzleFilterArgs = {
  readonly namespace: string;
  readonly rating: number;
  readonly halfWindow: number | null;
  readonly ownerId: string;
  readonly historyFilter: PuzzleFeedHistoryFilter;
  readonly themes: readonly string[];
  readonly currentPuzzleId: string | null;
};

function buildHistoryCondition(
  ownerId: string,
  historyFilter: PuzzleFeedHistoryFilter
): SqlFragment | null {
  if (ownerId.length === 0 || historyFilter === 'any') return null;
  if (historyFilter === 'neverSeen') {
    return sql<void>`
      id NOT IN (
        SELECT puzzle_id
        FROM chess_puzzle_interactions
        WHERE owner_id = ${ownerId}
      )
    `;
  }
  if (historyFilter === 'seen') {
    return sql<void>`
      id IN (
        SELECT puzzle_id
        FROM chess_puzzle_interactions
        WHERE owner_id = ${ownerId}
      )
    `;
  }
  return sql<void>`
    id IN (
      SELECT puzzle_id
      FROM chess_puzzle_interactions
      WHERE owner_id = ${ownerId}
    )
    AND id NOT IN (
      SELECT puzzle_id
      FROM chess_puzzle_interactions
      WHERE owner_id = ${ownerId}
        AND kind = ${PUZZLE_INTERACTION_KIND.solved}
    )
  `;
}

function buildThemeCondition(themes: readonly string[]): SqlFragment | null {
  if (themes.length === 0) return null;
  const matches = themes.map(
    (theme) => sql<void>`instr(themes, ${`"${theme}"`}) > 0`
  );
  return sql<void>`(${join(matches, ' OR ')})`;
}

function qualityConditions(): SqlFragment[] {
  return [
    sql<void>`popularity >= ${PUZZLE_MIN_POPULARITY}`,
    sql<void>`nb_plays >= ${PUZZLE_MIN_PLAYS}`,
  ];
}

export function buildPuzzleFilterConditions(
  args: BuildPuzzleFilterArgs
): SqlFragment[] {
  const conditions: SqlFragment[] = [
    sql<void>`deleted_at IS NULL`,
    puzzleNamespaceCondition(args.namespace),
    ...qualityConditions(),
  ];
  if (args.halfWindow !== null) {
    conditions.push(
      sql<void>`rating >= ${Math.max(0, args.rating - args.halfWindow)}`,
      sql<void>`rating <= ${args.rating + args.halfWindow}`
    );
  }
  const history = buildHistoryCondition(args.ownerId, args.historyFilter);
  if (history !== null) conditions.push(history);
  const themes = buildThemeCondition(args.themes);
  if (themes !== null) conditions.push(themes);
  if (args.currentPuzzleId !== null && args.currentPuzzleId.length > 0) {
    conditions.push(sql<void>`id != ${args.currentPuzzleId}`);
  }
  return conditions;
}

function whereFromConditions(conditions: SqlFragment[]): SqlFragment {
  if (conditions.length === 0) return empty;
  return sql<void>`WHERE ${join(conditions, ' AND ')}`;
}

const CANDIDATE_ORDER = sql<void>`ORDER BY popularity DESC, nb_plays DESC, id ASC`;

export type BuildPuzzleCandidatesSqlArgs = BuildPuzzleFilterArgs & {
  readonly pickOffset?: number;
};

export function capPuzzleCandidateOffset(
  pickOffset: number,
  catalogSize: number
): number {
  if (pickOffset <= 0 || catalogSize <= 0) return 0;
  return Math.min(
    pickOffset,
    Math.max(0, catalogSize - PUZZLE_CANDIDATE_LIMIT)
  );
}

export function buildPuzzleCandidatesSql(
  args: BuildPuzzleCandidatesSqlArgs
): Sql<PuzzleCandidateRow> {
  const pickOffset = args.pickOffset ?? 0;
  const whereClause = whereFromConditions(buildPuzzleFilterConditions(args));
  if (args.halfWindow === null) {
    return sql<PuzzleCandidateRow>`
      SELECT id, rating
      FROM chess_puzzles
      ${whereClause}
      ORDER BY ABS(rating - ${args.rating}) ASC, popularity DESC,
        nb_plays DESC, id ASC
      LIMIT ${PUZZLE_CANDIDATE_LIMIT}
    `;
  }
  return sql<PuzzleCandidateRow>`
    SELECT id, rating
    FROM chess_puzzles
    ${whereClause}
    ${CANDIDATE_ORDER}
    LIMIT ${PUZZLE_CANDIDATE_LIMIT}
    OFFSET ${pickOffset}
  `;
}

export type PuzzleExhaustedCandidateRow = PuzzleCandidateRow & {
  readonly last_at: string | null;
};

export type BuildExhaustedPuzzleCandidatesArgs = {
  readonly namespace: string;
  readonly ownerId: string;
  readonly themes: readonly string[];
  readonly currentPuzzleId: string | null;
};

export function buildExhaustedPuzzleCandidatesSql(
  args: BuildExhaustedPuzzleCandidatesArgs
): Sql<PuzzleExhaustedCandidateRow> {
  const conditions: SqlFragment[] = [
    sql<void>`deleted_at IS NULL`,
    puzzleNamespaceCondition(args.namespace),
    ...qualityConditions(),
    sql<void>`id IN (
      SELECT puzzle_id
      FROM chess_puzzle_interactions
      WHERE owner_id = ${args.ownerId}
    )`,
  ];
  const themes = buildThemeCondition(args.themes);
  if (themes !== null) conditions.push(themes);
  if (args.currentPuzzleId !== null && args.currentPuzzleId.length > 0) {
    conditions.push(sql<void>`id != ${args.currentPuzzleId}`);
  }
  return sql<PuzzleExhaustedCandidateRow>`
    SELECT
      id,
      rating,
      (
        SELECT MAX(i.at)
        FROM chess_puzzle_interactions i
        WHERE i.owner_id = ${args.ownerId}
          AND i.puzzle_id = chess_puzzles.id
      ) AS last_at
      , (
        SELECT MAX(i.activity_order)
        FROM chess_puzzle_interactions i
        WHERE i.owner_id = ${args.ownerId}
          AND i.puzzle_id = chess_puzzles.id
      ) AS last_order
    FROM chess_puzzles
    ${whereFromConditions(conditions)}
    ORDER BY last_order ASC, last_at ASC, id ASC
    LIMIT ${PUZZLE_CANDIDATE_LIMIT}
  `;
}

export type PuzzleCountRow = { readonly value: number };

export function buildPuzzleMatchedCountSql(
  args: BuildPuzzleFilterArgs
): Sql<PuzzleCountRow> {
  const whereClause = whereFromConditions(buildPuzzleFilterConditions(args));
  return sql<PuzzleCountRow>`
    SELECT COUNT(*) AS value
    FROM chess_puzzles
    ${whereClause}
  `;
}

export function buildPuzzleTotalCountSql(
  namespace: string
): Sql<PuzzleCountRow> {
  return sql<PuzzleCountRow>`
    SELECT COUNT(*) AS value
    FROM chess_puzzles
    WHERE deleted_at IS NULL
      AND ${puzzleNamespaceCondition(namespace)}
  `;
}

export function buildPuzzleBandCountSql(args: {
  readonly namespace: string;
  readonly rating: number;
  readonly halfWindow: number | null;
}): Sql<PuzzleCountRow> {
  const conditions: SqlFragment[] = [
    sql<void>`deleted_at IS NULL`,
    puzzleNamespaceCondition(args.namespace),
  ];
  if (args.halfWindow !== null) {
    conditions.push(
      sql<void>`rating >= ${Math.max(0, args.rating - args.halfWindow)}`,
      sql<void>`rating <= ${args.rating + args.halfWindow}`
    );
  }
  return sql<PuzzleCountRow>`
    SELECT COUNT(*) AS value
    FROM chess_puzzles
    ${whereFromConditions(conditions)}
  `;
}

export function pickPuzzleIdFromPool(args: {
  rows: readonly PuzzleCandidateRow[];
  rating: number;
  preferredBand: number;
  seed: string;
}): string | null {
  const { rows, rating, preferredBand, seed } = args;
  if (rows.length === 0) return null;
  const inBand = rows.filter(
    (r) => Math.abs(r.rating - rating) <= preferredBand
  );
  const pool = inBand.length > 0 ? inBand : rows;
  const idx = hashSeed(seed) % pool.length;
  return pool[idx]?.id ?? null;
}

export const DEFAULT_PUZZLE_RATING = PUZZLE_RATING_DEFAULT;
export const PUZZLE_PREFERRED_BAND = 50;

export type PuzzleCandidateQueryResult = {
  readonly rows: readonly PuzzleCandidateRow[];
  readonly isLoading: boolean;
};

export function resolvePuzzlePickOffset(
  seed: string,
  catalogSize: number
): number {
  const rawOffset = hashSeed(seed) % (PUZZLE_CANDIDATE_MAX_OFFSET + 1);
  return capPuzzleCandidateOffset(rawOffset, catalogSize);
}

export function selectPuzzleCandidates(
  banded: PuzzleCandidateQueryResult,
  fallback: PuzzleCandidateQueryResult
): PuzzleCandidateQueryResult {
  if (banded.rows.length > 0) return banded;
  return fallback;
}

export type PuzzlePickSource = 'unseen' | 'widened' | 'exhausted';

export type PuzzlePick = {
  readonly puzzleId: string | null;
  readonly source: PuzzlePickSource | null;
};

export function pickNextPuzzle(args: {
  readonly banded: PuzzleCandidateQueryResult;
  readonly fallback: PuzzleCandidateQueryResult;
  readonly exhausted: readonly PuzzleExhaustedCandidateRow[];
  readonly rating: number;
  readonly seed: string;
}): PuzzlePick {
  const { rating, seed } = args;
  if (args.banded.rows.length > 0) {
    return {
      puzzleId: pickPuzzleIdFromPool({
        rows: args.banded.rows,
        rating,
        preferredBand: PUZZLE_PREFERRED_BAND,
        seed,
      }),
      source: 'unseen',
    };
  }
  const nearest = args.fallback.rows[0];
  if (nearest !== undefined) return { puzzleId: nearest.id, source: 'widened' };
  const oldest = args.exhausted[0];
  if (oldest !== undefined) return { puzzleId: oldest.id, source: 'exhausted' };
  return { puzzleId: null, source: null };
}

function isAwaitingCandidates(args: {
  readonly banded: PuzzleCandidateQueryResult;
  readonly fallback: PuzzleCandidateQueryResult;
  readonly exhausted: PuzzleCandidateQueryResult;
  readonly poolReady: boolean;
}): boolean {
  const { banded, fallback, exhausted, poolReady } = args;
  if (banded.isLoading) return true;
  if (banded.rows.length > 0) return false;
  if (fallback.isLoading) return true;
  if (fallback.rows.length === 0 && exhausted.isLoading) return true;
  return !poolReady;
}

export function computeNextPuzzleLoading(args: {
  myId: string;
  banded: PuzzleCandidateQueryResult;
  fallback: PuzzleCandidateQueryResult;
  exhausted: PuzzleCandidateQueryResult;
  puzzleId: string | null;
  localPuzzleTotal: number;
  poolReady: boolean;
  online: boolean;
}): boolean {
  const { myId, puzzleId, localPuzzleTotal } = args;
  const poolReady = args.poolReady || !args.online;
  if (myId.length === 0) return true;
  if (isAwaitingCandidates({ ...args, poolReady })) return true;
  if (puzzleId !== null) return false;
  return localPuzzleTotal === 0 && !poolReady;
}

export function resolveProfilePuzzleRating(raw: unknown): number {
  if (typeof raw === 'number' && raw > 0) return raw;
  return DEFAULT_PUZZLE_RATING;
}
