import type { GameSeatLook as FrameSeatLook } from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameSeatLook } from '@pkgs/ui-root-client-ts/game-seat-swatch';

export function frameSwatch(look: FrameSeatLook): GameSeatLook {
  if (look.color === undefined) return { mark: look.mark };
  return typeof look.color === 'number'
    ? { color: `player${look.color}`, mark: look.mark }
    : { color: look.color, mark: look.mark };
}
