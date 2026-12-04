import {
  SYNTHETIC_POPULATION_EVENTS_PATH,
  SYNTHETIC_POPULATION_SETTINGS_PATH,
  SYNTHETIC_POPULATION_WORKERS_PATH,
  SYNTHETIC_USER_DIRECTORY_PATH,
  SYNTHETIC_USERS_PATH,
} from '@libs/observatory-shared-ts/observatory-routes';
import { defineSubClient, type SubClient } from '@libs/sub-client-ts/client';
import { type Component, createComponent, lazy } from 'solid-js';
import { type GameName, GameNamesProvider } from './game-names';

type LoadGames = () => Promise<readonly GameName[]>;

function lazyScreen(
  loadGames: LoadGames,
  loadScreen: () => Promise<Component>
): Component {
  return lazy(async () => {
    const [games, screen] = await Promise.all([loadGames(), loadScreen()]);
    return {
      default: () =>
        createComponent(GameNamesProvider, {
          games,
          get children() {
            return createComponent(screen, {});
          },
        }),
    };
  });
}

function screenRoute(
  loadGames: LoadGames,
  path: string,
  loadScreen: () => Promise<Component>
) {
  return { path, component: lazyScreen(loadGames, loadScreen) };
}

function populationRoutes(loadGames: LoadGames) {
  return [
    screenRoute(
      loadGames,
      SYNTHETIC_USERS_PATH,
      async () =>
        (await import('./synthetic-population-screen'))
          .SyntheticPopulationScreen
    ),
    screenRoute(
      loadGames,
      SYNTHETIC_USER_DIRECTORY_PATH,
      async () =>
        (await import('./synthetic-users-screen')).SyntheticUsersScreen
    ),
    screenRoute(
      loadGames,
      SYNTHETIC_POPULATION_WORKERS_PATH,
      async () =>
        (await import('./synthetic-population-workers-screen'))
          .SyntheticPopulationWorkersScreen
    ),
    screenRoute(
      loadGames,
      SYNTHETIC_POPULATION_EVENTS_PATH,
      async () =>
        (await import('./synthetic-population-events-screen'))
          .SyntheticPopulationEventsScreen
    ),
    screenRoute(
      loadGames,
      SYNTHETIC_POPULATION_SETTINGS_PATH,
      async () =>
        (await import('./synthetic-population-settings-screen'))
          .SyntheticPopulationSettingsScreen
    ),
  ];
}

function syntheticUserRoutes(loadGames: LoadGames) {
  return [
    screenRoute(
      loadGames,
      `${SYNTHETIC_USERS_PATH}/:id`,
      async () => (await import('./synthetic-user-screen')).SyntheticUserScreen
    ),
    screenRoute(
      loadGames,
      `${SYNTHETIC_USERS_PATH}/:id/events`,
      async () =>
        (await import('./synthetic-user-events-screen'))
          .SyntheticUserEventsScreen
    ),
    screenRoute(
      loadGames,
      `${SYNTHETIC_USERS_PATH}/:id/replay`,
      async () =>
        (await import('./synthetic-user-replay-screen'))
          .SyntheticUserReplayScreen
    ),
    screenRoute(
      loadGames,
      `${SYNTHETIC_USERS_PATH}/:id/inspector`,
      async () =>
        (await import('./synthetic-user-inspector-screen'))
          .SyntheticUserInspectorScreen
    ),
  ];
}

export function createSyntheticPopulationClient(options: {
  readonly loadGames: LoadGames;
}): SubClient {
  return defineSubClient({
    name: 'synthetic-population',
    routes: [
      ...populationRoutes(options.loadGames),
      ...syntheticUserRoutes(options.loadGames),
    ],
  });
}
