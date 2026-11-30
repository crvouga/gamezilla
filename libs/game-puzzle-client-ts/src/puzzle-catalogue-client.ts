import { catalogueSources } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { defineSubClient } from '@libs/sub-client-ts/client';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { Href } from '@pkgs/ui-root-shared-ts/href';
import { createComponent, lazy } from 'solid-js';
import type { CatalogueLoadCopy } from './catalogue-load-client';
import type { GamePuzzlesClient } from './puzzle-client';

/** A registered game's client, as far as its catalogue file needs. */
export type CatalogueGameClient = {
  readonly id: string;
  readonly puzzles?: Pick<GamePuzzlesClient, 'catalogue'> | undefined;
};

/**
 * Loading the puzzle catalogue from a game's file, for administrators,
 * exactly when a registered game offers one. The loader downloads only when
 * it is opened. One game's file has the page; a second needs a choice of
 * game, which the loader does not offer yet.
 */
export function createPuzzleCatalogueClient(options: {
  /** The loader's page, under administration's page. */
  readonly path: string;
  readonly administration: Href;
  readonly turnGames: TurnGames;
  readonly clients: readonly CatalogueGameClient[];
}) {
  const offers = catalogueSources(options.turnGames);
  if (offers.length > 1)
    throw new Error(
      'More than one game loads a catalogue file: give the catalogue loader a choice of game before registering a second'
    );
  const offer = offers[0];
  const game =
    offer === undefined
      ? undefined
      : options.turnGames.games.find(
          (registered) =>
            registered.capabilities.puzzles?.namespace === offer.namespace
        );
  const copy: CatalogueLoadCopy | undefined = options.clients.find(
    (client) => client.id === game?.rules.id
  )?.puzzles?.catalogue;
  if (offer === undefined || copy === undefined)
    return defineSubClient({ name: 'puzzle-catalogue', routes: [] });
  return defineSubClient({
    name: 'puzzle-catalogue',
    routes: [
      {
        path: options.path,
        component: lazy(async () => {
          const { CatalogueLoadRoute } = await import('./catalogue-load-route');
          return {
            default: () =>
              createComponent(CatalogueLoadRoute, {
                offer,
                copy,
                administration: options.administration,
              }),
          };
        }),
      },
    ],
  });
}
