import type { GameSession } from '@libs/game-session-shared-ts/game-session-state';
import { t } from '@lingui/core/macro';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';

export type FrameRematchReadiness = {
  readonly of: (side: GameSide) => FrameReadiness | null;
  readonly note: () => string | null;
};

export type FrameReadiness = {
  readonly label: string;
  readonly ready: boolean;
};

export function gameSessionRematchReadiness(
  game: () => GameSession | null
): FrameRematchReadiness {
  return {
    of: () => null,
    note: () =>
      game()?.status === 'completed' ? t`Host starts the rematch.` : null,
  };
}
