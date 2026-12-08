import { TURN_GAMES } from '@libs/game-catalog-shared-ts/turn-games';
import { gamePuzzleSubs } from '@libs/game-puzzle-shared-ts/sub';
import { GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';
import { composeSubs } from '@libs/sub-shared-ts/compose';

export const LOADED_GAME_PLUGINS = {
  games: GAME_DEFINITIONS,
  turnGames: TURN_GAMES,
  puzzleContents: composeSubs(gamePuzzleSubs(GAME_DEFINITIONS)).puzzleContents,
} as const;
