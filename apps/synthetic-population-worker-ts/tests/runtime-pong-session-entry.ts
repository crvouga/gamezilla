import { startSessionRealm } from '@apps/synthetic-population-worker-ts/session-realm';
import { PLAYABLE_GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';

const pong = PLAYABLE_GAME_DEFINITIONS.find((game) => game.id === 'pong');
if (pong?.automation === undefined)
  throw new Error('Pong is not registered with its continuous automation');
startSessionRealm([pong.automation]);
