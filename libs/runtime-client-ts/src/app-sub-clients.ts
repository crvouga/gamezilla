import { ACCOUNT_PRIVACY_CLIENT } from '@libs/account-privacy-client-ts/sub-client';
import { BILLING_CLIENT } from '@libs/billing-client-ts/sub-client';
import { FRIENDS_CLIENT } from '@libs/friends-client-ts/sub-client';
import { TURN_GAMES } from '@libs/game-catalog-shared-ts/turn-games';
import { createMultiplayerLinkClient } from '@libs/game-matchmaking-client-ts/multiplayer-link-client';
import { createPuzzleCatalogueClient } from '@libs/game-puzzle-client-ts/puzzle-catalogue-client';
import { createPuzzleLinkClient } from '@libs/game-puzzle-client-ts/puzzle-link-client';
import { GAME_CLIENT_DEFINITIONS } from '@libs/games-client-ts/game-plugins.client';
import { GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';
import { NOTIFICATIONS_CLIENT } from '@libs/notifications-client-ts/sub-client';
import { LIVE_REPORTING_CLIENT } from '@libs/observatory-client-ts/reporting-client';
import { OBSERVATORY_CLIENT } from '@libs/observatory-client-ts/sub-client';
import {
  ADMINISTRATION_PATH,
  PUZZLE_CATALOGUE_PATH,
} from '@libs/observatory-shared-ts/observatory-routes';
import { PROFILE_CLIENT } from '@libs/profile-client-ts/sub-client';
import { SEARCH_CLIENT } from '@libs/search-client-ts/sub-client';
import { createSpacesClient } from '@libs/spaces-client-ts/sub-client';
import { defineSubClient, type SubClient } from '@libs/sub-client-ts/client';
import { createSyntheticPopulationClient } from '@libs/synthetic-population-client-ts/sub-client';

const SPACES_CLIENT = createSpacesClient({
  registry: {
    games: GAME_DEFINITIONS,
    clients: GAME_CLIENT_DEFINITIONS,
  },
});

const PUZZLE_CATALOGUE_CLIENT = createPuzzleCatalogueClient({
  path: PUZZLE_CATALOGUE_PATH,
  administration: ADMINISTRATION_PATH,
  turnGames: TURN_GAMES,
  clients: GAME_CLIENT_DEFINITIONS,
});

const SYNTHETIC_POPULATION_CLIENT = createSyntheticPopulationClient({
  loadGames: () => Promise.resolve(GAME_CLIENT_DEFINITIONS),
});

export const APP_SUB_CLIENTS: readonly SubClient[] = [
  PROFILE_CLIENT,
  ACCOUNT_PRIVACY_CLIENT,
  SPACES_CLIENT,
  createPuzzleLinkClient(TURN_GAMES),
  createMultiplayerLinkClient(TURN_GAMES),
  FRIENDS_CLIENT,
  NOTIFICATIONS_CLIENT,
  SEARCH_CLIENT,
  BILLING_CLIENT,
  defineSubClient({
    ...LIVE_REPORTING_CLIENT,
    routes: OBSERVATORY_CLIENT.routes,
  }),
  SYNTHETIC_POPULATION_CLIENT,
  PUZZLE_CATALOGUE_CLIENT,
];
