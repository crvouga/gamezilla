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

export type CatalogueGamesSource = {
  readonly turnGames: TurnGames;
  readonly clients: readonly CatalogueGameClient[];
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

type PuzzleCatalogueOptions =
  | {
      readonly path: Href;
      readonly administration: Href;
      readonly turnGames: TurnGames;
      readonly clients: readonly CatalogueGameClient[];
    }
  | {
      readonly path: Href;
      readonly administration: Href;
      readonly loadGames: () => Promise<CatalogueGamesSource>;
    };

type DeferredCatalogueOptions = {
  readonly path: Href;
  readonly administration: Href;
  readonly loadGames: () => Promise<CatalogueGamesSource>;
};

function deferredCatalogueGamesComponent(
  options: DeferredCatalogueOptions,
  loadList: () => Promise<readonly CatalogueGame[]>
) {
  return lazy(async () => {
    const [{ CatalogueGamesRoute }, games] = await Promise.all([
      GAMES_PAGE.load(),
      loadList(),
    ]);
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
  });
}

function deferredCatalogueLoadComponent(
  options: DeferredCatalogueOptions,
  loadList: () => Promise<readonly CatalogueGame[]>
) {
  return lazy(async () => {
    const [{ CatalogueGameOrListRoute }, games] = await Promise.all([
      LOAD_PAGE.load(),
      loadList(),
    ]);
    return {
      default: () =>
        createComponent(CatalogueGameOrListRoute, {
          administration: options.administration,
          catalogues: options.path,
          games,
          gamePath: (gameId) => catalogueGamePath(options.path, gameId),
        }),
    };
  });
}

function createDeferredCatalogueClient(options: DeferredCatalogueOptions) {
  const loadList = async () => {
    const source = await options.loadGames();
    return catalogueGames(source.turnGames, source.clients);
  };
  return defineSubClient({
    name: 'puzzle-catalogue',
    routes: [
      {
        path: options.path,
        component: deferredCatalogueGamesComponent(options, loadList),
      },
      {
        path: catalogueGamePath(options.path, ':gameId'),
        component: deferredCatalogueLoadComponent(options, loadList),
      },
    ],
  });
}

export function createPuzzleCatalogueClient(options: PuzzleCatalogueOptions) {
  if ('loadGames' in options) {
    return createDeferredCatalogueClient(options);
  }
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
