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

// Each page downloads only when it is opened, or when the shell prefetches it.
const GAMES_PAGE = deferredModule(() => import('./catalogue-games-route'));
const LOAD_PAGE = deferredModule(() => import('./catalogue-load-route'));

/** A registered game's client, as far as its catalogue file needs. */
export type CatalogueGameClient = {
  readonly id: string;
  readonly puzzles?: Pick<GamePuzzlesClient, 'catalogue'> | undefined;
};

/** A game whose catalogue loads from a file, with the words its loader uses. */
type CatalogueGame = {
  readonly id: string;
  readonly offer: CatalogueSourceOffer;
  readonly copy: CatalogueLoadCopy;
};

/** The loader page of the game `gameId`, under the choice of game at `path`. */
export function catalogueGamePath(path: Href, gameId: string): Href {
  return `${path}/${gameId}`;
}

/** Every registered game that offers a catalogue file and names it. */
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
/**
 * Loading puzzle catalogues from games' files, for administrators: a page
 * at `path` choosing among every registered game that offers a file, and
 * each such game's loader at `catalogueGamePath(path, id)`. Every page
 * downloads only when it is opened or the shell prefetches it.
 */
export function createPuzzleCatalogueClient(options: {
  /** The choice of game, under administration's page. */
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
