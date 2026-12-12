import { ACCOUNT_PRIVACY_CLIENT } from '@libs/account-privacy-client-ts/sub-client';
import { deferredModule } from '@libs/app-root-client-ts/create-client';
import { BILLING_CLIENT } from '@libs/billing-client-ts/sub-client';
import { FRIENDS_CLIENT } from '@libs/friends-client-ts/sub-client';
import { createMultiplayerLinkClient } from '@libs/game-matchmaking-client-ts/multiplayer-link-client';
import { createPuzzleCatalogueClient } from '@libs/game-puzzle-client-ts/puzzle-catalogue-client';
import { createPuzzleLinkClient } from '@libs/game-puzzle-client-ts/puzzle-link-client';
import { NOTIFICATIONS_CLIENT } from '@libs/notifications-client-ts/sub-client';
import { OBSERVATORY_CLIENT } from '@libs/observatory-client-ts/sub-client';
import {
  ADMINISTRATION_PATH,
  PUZZLE_CATALOGUE_PATH,
} from '@libs/observatory-shared-ts/observatory-routes';
import { PROFILE_CLIENT } from '@libs/profile-client-ts/sub-client';
import { SEARCH_CLIENT } from '@libs/search-client-ts/sub-client';
import { createDeferredGameRegistry } from '@libs/spaces-client-ts/games-provider';
import { createSpacesClient } from '@libs/spaces-client-ts/sub-client';
import { defineSubClient, type SubClient } from '@libs/sub-client-ts/client';
import { createSyntheticPopulationClient } from '@libs/synthetic-population-client-ts/sub-client';
import {
  DeferredLiveSessionReporter,
  prefetchLiveSessionReporter,
} from './deferred-live-reporter';

const GAME_PLUGINS = deferredModule(async () => {
  const rules = await import('./game-plugins-bundle');
  const { GAME_CLIENT_DEFINITIONS } = await import(
    '@libs/games-client-ts/game-plugins.client'
  );
  return { ...rules, GAME_CLIENT_DEFINITIONS };
});

const loadedListeners: (() => void)[] = [];

export function onAppGamePluginsLoaded(listener: () => void): () => void {
  if (GAME_PLUGINS.peek() !== undefined) listener();
  loadedListeners.push(listener);
  return () => {
    const index = loadedListeners.indexOf(listener);
    if (index >= 0) loadedListeners.splice(index, 1);
  };
}

const GAME_REGISTRY = createDeferredGameRegistry(async () => {
  const loaded = await GAME_PLUGINS.load();
  for (const listener of [...loadedListeners]) listener();
  return {
    games: loaded.GAME_DEFINITIONS,
    clients: loaded.GAME_CLIENT_DEFINITIONS,
  };
});

async function loadTurnGames() {
  await GAME_REGISTRY.load();
  const loaded = await GAME_PLUGINS.load();
  return loaded.TURN_GAMES;
}

const SPACES_CLIENT = createSpacesClient({
  registry: GAME_REGISTRY,
});

const PUZZLE_CATALOGUE_CLIENT = createPuzzleCatalogueClient({
  path: PUZZLE_CATALOGUE_PATH,
  administration: ADMINISTRATION_PATH,
  loadGames: async () => {
    await GAME_REGISTRY.load();
    const loaded = await GAME_PLUGINS.load();
    return {
      turnGames: loaded.TURN_GAMES,
      clients: loaded.GAME_CLIENT_DEFINITIONS,
    };
  },
});

const SYNTHETIC_POPULATION_CLIENT = createSyntheticPopulationClient({
  loadGames: async () => {
    await GAME_REGISTRY.load();
    const loaded = await GAME_PLUGINS.load();
    return loaded.GAME_CLIENT_DEFINITIONS;
  },
});

export const APP_SUB_CLIENTS: readonly SubClient[] = [
  PROFILE_CLIENT,
  ACCOUNT_PRIVACY_CLIENT,
  SPACES_CLIENT,
  createPuzzleLinkClient(loadTurnGames),
  createMultiplayerLinkClient(loadTurnGames),
  FRIENDS_CLIENT,
  NOTIFICATIONS_CLIENT,
  SEARCH_CLIENT,
  BILLING_CLIENT,
  defineSubClient({
    name: 'observatory',
    routes: OBSERVATORY_CLIENT.routes,
    session: DeferredLiveSessionReporter,
    prefetch: prefetchLiveSessionReporter,
  }),
  SYNTHETIC_POPULATION_CLIENT,
  PUZZLE_CATALOGUE_CLIENT,
];
