import type { GameSessionSide } from '@libs/game-session-shared-ts/game-session-state';

export function sideRecord<Value>(
  valueOf: (side: GameSessionSide) => Value
): Record<GameSessionSide, Value> {
  return {
    white: valueOf('white'),
    black: valueOf('black'),
    red: valueOf('red'),
    blue: valueOf('blue'),
  };
}
