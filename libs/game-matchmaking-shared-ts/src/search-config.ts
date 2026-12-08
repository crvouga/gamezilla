import { asKeywordRecord } from '@pkgs/keyword-shared-ts/keyword';
import type { FormulaWire } from '@pkgs/matchmaking-root-shared-ts/formula-wire';
import type { MatchmakingSchema } from '@pkgs/matchmaking-root-shared-ts/schema';
import { partitionSignatureFor } from '@pkgs/matchmaking-sql-shared-ts/matching';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';

export { searchIdFor as opponentSearchId } from '@pkgs/matchmaking-root-shared-ts/identity';

export const OPPONENT_POOL_KEY = 'matchmaking/pool';
export const OPPONENT_RATING_KEY = 'player/rating';
export const OPPONENT_TIME_CONTROL_KEY = 'chess/time-control';

export function opponentPool(timeControl: string, rules: TurnGames): string {
  return `${rules.forControl(timeControl).id}.${timeControl.split('/').at(-1)}`;
}

export function opponentPoolSignature(
  timeControl: string,
  rules: TurnGames
): string {
  return partitionSignatureFor(
    asKeywordRecord(
      { [OPPONENT_POOL_KEY]: opponentPool(timeControl, rules) },
      'opponent pool'
    ),
    [OPPONENT_POOL_KEY]
  );
}

export const OPPONENT_SEARCH_SCHEMA: MatchmakingSchema = {
  partitionKeys: [OPPONENT_POOL_KEY],
  primaryNumericKey: OPPONENT_RATING_KEY,
  bucketWidth: 50,
};
export const OPPONENT_SEARCH_RADIUS = {
  baseRadius: 50,
  radiusGrowthPerSecond: 10,
  maxRadius: 400,
};

export type OpponentSearchRange = {
  readonly radius: number;
  readonly maxRadius: number;
  readonly widest: boolean;
};

export function opponentSearchRange(seconds: number): OpponentSearchRange {
  const waited = Math.max(0, Math.floor(seconds));
  const radius = Math.min(
    OPPONENT_SEARCH_RADIUS.maxRadius,
    OPPONENT_SEARCH_RADIUS.baseRadius +
      waited * OPPONENT_SEARCH_RADIUS.radiusGrowthPerSecond
  );
  return {
    radius,
    maxRadius: OPPONENT_SEARCH_RADIUS.maxRadius,
    widest: radius >= OPPONENT_SEARCH_RADIUS.maxRadius,
  };
}
export const OPPONENT_SEARCH_FORMULAS: readonly FormulaWire[] = [
  {
    numeric: [{ path: OPPONENT_RATING_KEY, weight: 1 }],
    partition: [{ path: OPPONENT_POOL_KEY }],
  },
];
