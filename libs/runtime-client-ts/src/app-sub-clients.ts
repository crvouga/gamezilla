import { TURN_GAMES } from '@libs/game-catalog-shared-ts/turn-games';
/**
 * The client half of the composition root: which bounded contexts this
 * product's UI runs, and in what order they nest.
 *
 * Order is meaningful and is chosen here, not by any sub. A provider
 * mounted earlier is outermost, so a sub may read context published by
 * one listed above it — friends registers a notification source before
 * notifications reads it, and fills profile's slots before profile's screen
 * renders.
 */

import { ACCOUNT_PRIVACY_CLIENT } from '@libs/account-privacy-client-ts/sub-client';
import { BILLING_CLIENT } from '@libs/billing-client-ts/sub-client';
import { FRIENDS_CLIENT } from '@libs/friends-client-ts/sub-client';
import { createMultiplayerLinkClient } from '@libs/game-matchmaking-client-ts/multiplayer-link-client';
import { createPuzzleLinkClient } from '@libs/game-puzzle-client-ts/puzzle-link-client';
import { GAME_CLIENT_DEFINITIONS } from '@libs/games-client-ts/game-plugins.client';
import { GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';
import { NOTIFICATIONS_CLIENT } from '@libs/notifications-client-ts/sub-client';
import { LIVE_REPORTING_CLIENT } from '@libs/observatory-client-ts/reporting-client';
import { OBSERVATORY_CLIENT } from '@libs/observatory-client-ts/sub-client';
import { PUZZLE_CATALOGUE_PATH } from '@libs/observatory-shared-ts/observatory-routes';
import { PROFILE_CLIENT } from '@libs/profile-client-ts/sub-client';
import { SEARCH_CLIENT } from '@libs/search-client-ts/sub-client';
import { createSpacesClient } from '@libs/spaces-client-ts/sub-client';
import { defineSubClient, type SubClient } from '@libs/sub-client-ts/client';
import { createSyntheticPopulationClient } from '@libs/synthetic-population-client-ts/sub-client';
import { lazy } from 'solid-js';

/**
 * Games depend on spaces, so the composition root hands spaces its plugin
 * registry. The complete registry is available at startup.
 */
const SPACES_CLIENT = createSpacesClient({
  registry: {
    games: GAME_DEFINITIONS,
    clients: GAME_CLIENT_DEFINITIONS,
  },
});

/**
 * Administration's tools. Every screen is loaded only when it is opened and
 * shows its own permission decision, so people who play never download it.
 */
const PUZZLE_CATALOGUE_CLIENT = defineSubClient({
  name: 'puzzle-catalogue',
  routes: [
    {
      path: PUZZLE_CATALOGUE_PATH,
      component: lazy(async () => ({
        default: (
          await import('@libs/chess-puzzle-client-ts/puzzle-management-screen')
        ).PuzzleManagementScreen,
      })),
    },
  ],
});

const SYNTHETIC_POPULATION_CLIENT = createSyntheticPopulationClient({
  loadGames: () => Promise.resolve(GAME_CLIENT_DEFINITIONS),
});

export const APP_SUB_CLIENTS: readonly SubClient[] = [
  // Profile is outermost: a space's room roster reads the local profile, so
  // the profile provider has to be above the room provider.
  PROFILE_CLIENT,
  ACCOUNT_PRIVACY_CLIENT,
  SPACES_CLIENT,
  createPuzzleLinkClient(TURN_GAMES),
  createMultiplayerLinkClient(TURN_GAMES),
  // Friends registers a notification source, so it mounts above the inbox
  // that reads it.
  FRIENDS_CLIENT,
  NOTIFICATIONS_CLIENT,
  SEARCH_CLIENT,
  BILLING_CLIENT,
  // Every app reports that it is online now; administrators also open the
  // dashboard and the User Observatory.
  defineSubClient({
    ...LIVE_REPORTING_CLIENT,
    routes: OBSERVATORY_CLIENT.routes,
  }),
  SYNTHETIC_POPULATION_CLIENT,
  PUZZLE_CATALOGUE_CLIENT,
];
