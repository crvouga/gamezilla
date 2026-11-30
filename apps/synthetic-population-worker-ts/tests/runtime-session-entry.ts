import { startSessionRealm } from '@apps/synthetic-population-worker-ts/session-realm';
import { PLAYABLE_GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';
import { gameSides } from '@pkgs/turn-game-shared-ts/game-rules';

const game = PLAYABLE_GAME_DEFINITIONS.find(
  (candidate) =>
    candidate.turnGame?.capabilities.matchmaking !== undefined &&
    gameSides(candidate.turnGame.rules).length === 2
);
if (game?.automation === undefined)
  throw new Error('No two-person matching turn game is registered');
startSessionRealm([game.automation]);
