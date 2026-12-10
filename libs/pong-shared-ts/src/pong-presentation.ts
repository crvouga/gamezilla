import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { PongConfig } from './pong-config';
import type { PongState } from './pong-state';

export function createPongPredictionError(config: PongConfig) {
  return (
    predicted: PongState,
    authoritative: PongState,
    side: GameSide
  ): number | null => {
    if (
      predicted.phase !== authoritative.phase ||
      predicted.feedback.points !== authoritative.feedback.points
    )
      return null;
    const paddle = side === 'white' ? 'left' : 'right';
    return (
      Math.abs(predicted.paddles[paddle].y - authoritative.paddles[paddle].y) /
      config.height
    );
  };
}
