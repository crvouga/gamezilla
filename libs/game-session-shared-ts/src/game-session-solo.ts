import type { GameSession } from './game-session-state';

export function creatorAloneInGameSession(game: GameSession): boolean {
  return game.sides.every(
    (side) => game[side].person === '' || game[side].person === game.creator
  );
}
