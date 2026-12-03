import { requireRequestStore } from '@libs/app-root-shared-ts/request-scope';
import { catalogueSources } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import type { SubServer } from '@libs/sub-shared-ts/server';
import { defineSubServer } from '@libs/sub-shared-ts/server';
import { getOperationObjects } from '@pkgs/sync-engine-server-ts/operation-objects';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { createCatalogueLoadConsumer } from './catalogue-load-consumer';
import {
  catalogueSourceRunner,
  uploadCatalogueSourceExecutor,
} from './catalogue-source-executor';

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
      queryRunners: [
        catalogueSourceRunner(offers, () => requireRequestStore().objectStore),
      ],
      mutationExecutors: [
        uploadCatalogueSourceExecutor(offers, getOperationObjects),
      ],
    }),
  ];
}
