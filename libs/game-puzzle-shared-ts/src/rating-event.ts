import type { PuzzleOutcomeKind } from './interaction-entities';

export const PUZZLE_RATING_EVENT_ID_SEPARATOR = '|';

export function puzzleRatingEventId(ownerId: string, puzzleId: string): string {
  return `${ownerId}${PUZZLE_RATING_EVENT_ID_SEPARATOR}${puzzleId}`;
}

export type PuzzleRatingEvent = {
  readonly puzzleId: string;
  readonly puzzleRating: number;
  readonly outcome: PuzzleOutcomeKind;
  readonly scorePermille: number;
  readonly ratingBefore: number;
  readonly ratingAfter: number;
  readonly ratingDeviationBefore: number;
  readonly ratingDeviationAfter: number;
  readonly at: string;
};

export type PuzzleRatingEventSqlRow = {
  readonly puzzle_id: string;
  readonly puzzle_rating: number | null;
  readonly outcome: string;
  readonly score_permille: number | null;
  readonly rating_before: number | null;
  readonly rating_after: number | null;
  readonly rating_deviation_before: number | null;
  readonly rating_deviation_after: number | null;
  readonly at: string;
};

function intOf(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : fallback;
}

function outcomeOf(value: unknown): PuzzleOutcomeKind {
  return value === 'solved' || value === 'abandoned' ? value : 'failed';
}

export function ratingEventFromSql(
  row: PuzzleRatingEventSqlRow
): PuzzleRatingEvent {
  return {
    puzzleId: row.puzzle_id,
    puzzleRating: intOf(row.puzzle_rating, 0),
    outcome: outcomeOf(row.outcome),
    scorePermille: intOf(row.score_permille, 0),
    ratingBefore: intOf(row.rating_before, 0),
    ratingAfter: intOf(row.rating_after, 0),
    ratingDeviationBefore: intOf(row.rating_deviation_before, 0),
    ratingDeviationAfter: intOf(row.rating_deviation_after, 0),
    at: row.at,
  };
}

export function ratingEventDelta(event: PuzzleRatingEvent): number {
  return event.ratingAfter - event.ratingBefore;
}
