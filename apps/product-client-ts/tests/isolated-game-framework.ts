import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';

export { defineGameClient } from '@libs/game-menu-client-ts/game-client';
export { GameMenu } from '@libs/game-menu-client-ts/game-menu';
export const games = createTurnGames([]);
