import {
  type CatalogueSourceOffer,
  catalogueSources,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { defineSubClient } from '@libs/sub-client-ts/client';
import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { Href } from '@pkgs/ui-root-shared-ts/href';
import { createComponent, lazy } from 'solid-js';
import type { CatalogueLoadCopy } from './catalogue-load-client';
import type { GamePuzzlesClient } from './puzzle-client';

const GAMES_PAGE = deferredModule(() => import('./catalogue-games-route'));
const LOAD_PAGE = deferredModule(() => import('./catalogue-load-route'));

export type CatalogueGameClient = {
  readonly id: string;
  readonly puzzles?: Pick<GamePuzzlesClient, 'catalogue'> | undefined;
};

type CatalogueGame = {
  readonly id: string;
  readonly offer: CatalogueSourceOffer;
  readonly copy: CatalogueLoadCopy;
};

export function catalogueGamePath(path: Href, gameId: string): Href {
  return `${path}/${gameId}`;
}

function catalogueGames(
  turnGames: TurnGames,
  clients: readonly CatalogueGameClient[]
): readonly CatalogueGame[] {
  return catalogueSources(turnGames).flatMap((offer) => {
    const id = turnGames.games.find(
      (registered) =>
        registered.capabilities.puzzles?.namespace === offer.namespace
    )?.rules.id;
    const copy = clients.find((client) => client.id === id)?.puzzles?.catalogue;
    return id === undefined || copy === undefined ? [] : [{ id, offer, copy }];
  });
}
export function createPuzzleCatalogueClient(options: {
  readonly path: Href;
  readonly administration: Href;
  readonly turnGames: TurnGames;
  readonly clients: readonly CatalogueGameClient[];
}) {
  const games = catalogueGames(options.turnGames, options.clients);
  return defineSubClient({
    name: 'puzzle-catalogue',
    routes: [
      {
        path: options.path,
        component: lazy(async () => {
          const { CatalogueGamesRoute } = await GAMES_PAGE.load();
          return {
            default: () =>
              createComponent(CatalogueGamesRoute, {
                administration: options.administration,
                games: games.map((game) => ({
                  id: game.id,
                  title: game.copy.title(),
                  caption: game.copy.subtitle(),
                })),
                gamePath: (gameId) => catalogueGamePath(options.path, gameId),
              }),
          };
        }),
      },
      ...games.map((game) => ({
        path: catalogueGamePath(options.path, game.id),
        component: lazy(async () => {
          const { CatalogueLoadRoute } = await LOAD_PAGE.load();
          return {
            default: () =>
              createComponent(CatalogueLoadRoute, {
                offer: game.offer,
                copy: game.copy,
                catalogues: options.path,
              }),
          };
        }),
      })),
    ],
  });
}
