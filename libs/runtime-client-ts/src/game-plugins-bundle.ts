import { TURN_GAMES } from '@libs/game-catalog-shared-ts/turn-games';
import { GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';

export async function loadGamePlugins() {
  const { GAME_CLIENT_DEFINITIONS } = await import(
    '@libs/games-client-ts/game-plugins.client'
  );
  return { TURN_GAMES, GAME_DEFINITIONS, GAME_CLIENT_DEFINITIONS };
}
