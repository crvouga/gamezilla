import { catalogueSources } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { defineSubClient } from '@libs/sub-client-ts/client';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { Href } from '@pkgs/ui-root-shared-ts/href';
import { createComponent } from 'solid-js';
import type { CatalogueLoadCopy } from './catalogue-load-client';
import type { GamePuzzlesClient } from './puzzle-client';

const CatalogueLoadRoute = deferredComponent(
  () => import('./catalogue-load-route'),
  'CatalogueLoadRoute'
);

/** A registered game's client, as far as its catalogue file needs. */
export type CatalogueGameClient = {
  readonly id: string;
  readonly puzzles?: Pick<GamePuzzlesClient, 'catalogue'> | undefined;
};

/**
 * Loading the puzzle catalogue from a game's file, for administrators,
 * exactly when a registered game offers one. The shell prefetches the loader
 * after opening. One game's file has the page; a second needs a choice of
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
        component: () =>
          createComponent(CatalogueLoadRoute, {
            offer,
            copy,
            administration: options.administration,
          }),
      },
    ],
  });
}
