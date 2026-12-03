import { ratePuzzleAttemptMutation } from '@libs/game-puzzle-shared-ts/rate-puzzle-attempt-mutation';
import { ratedStartKey } from '@libs/game-puzzle-shared-ts/rated-start-key';
import {
  PUZZLE_PROVISIONAL_RD,
  PUZZLE_RATING_DEFAULT,
  PUZZLE_RATING_DEFAULT_RD,
  PUZZLE_RATING_DEFAULT_VOLATILITY_MICROS,
  PUZZLE_RATING_RD_MIN,
} from '@libs/game-puzzle-shared-ts/rating';

export const PUZZLE_RATING_SCALE = {
  start: PUZZLE_RATING_DEFAULT,
  startDeviation: PUZZLE_RATING_DEFAULT_RD,
  startVolatilityMicros: PUZZLE_RATING_DEFAULT_VOLATILITY_MICROS,
  provisionalDeviation: PUZZLE_PROVISIONAL_RD,
  deviationFloor: PUZZLE_RATING_RD_MIN,
} as const;

export function ratedPuzzleStartKey(puzzleId: string, atMs: number): string {
  return ratedStartKey(puzzleId, atMs);
}

export const RATE_PUZZLE_ATTEMPT = ratePuzzleAttemptMutation;
