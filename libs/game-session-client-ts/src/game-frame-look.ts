import type { GameSeatLook } from '@pkgs/game-ui-client-ts/game-seat-swatch';
import type { GameSeatLook as FrameSeatLook } from '@pkgs/turn-game-shared-ts/game-frame';

export function frameSwatch(look: FrameSeatLook): GameSeatLook {
  if (look.color === undefined) return { mark: look.mark };
  return typeof look.color === 'number'
    ? { color: `player${look.color}`, mark: look.mark }
    : { color: look.color, mark: look.mark };
}
