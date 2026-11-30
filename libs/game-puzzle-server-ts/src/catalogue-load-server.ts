import { catalogueSources } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import type { SubServer } from '@libs/sub-shared-ts/server';
import { defineSubServer } from '@libs/sub-shared-ts/server';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { createCatalogueLoadConsumer } from './catalogue-load-consumer';
import { createCatalogueLoadApp } from './catalogue-load-route';

/**
 * Loading the catalogue from a game's file, exactly when a registered game
 * offers one (`PuzzlesCapability.source`): the file's routes and the worker
 * that loads it part by part.
 */
export function catalogueLoadServers(games: TurnGames): readonly SubServer[] {
  const offers = catalogueSources(games);
  if (offers.length === 0) return [];
  const consumer = createCatalogueLoadConsumer(games);
  return [
    defineSubServer({
      name: 'puzzle-catalogue',
      registerOutbox(registry) {
        registry.register(consumer);
      },
      routes: (ctx) => createCatalogueLoadApp(ctx.clock, offers),
    }),
  ];
}
