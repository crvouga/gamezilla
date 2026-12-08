import { PUZZLE_LINK_ROUTE } from '@libs/game-puzzle-shared-ts/puzzle-link';
import { defineSubClient } from '@libs/sub-client-ts/client';
import {
  deferredComponent,
  deferredModule,
} from '@pkgs/async-root-client-ts/deferred-component';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { createComponent } from 'solid-js';

const PUZZLE_LINK_SCREEN = deferredModule(() => import('./puzzle-link-screen'));

export type TurnGamesSource = TurnGames | (() => Promise<TurnGames>);

export function createPuzzleLinkClient(turnGames: TurnGamesSource) {
  const Screen =
    typeof turnGames === 'function'
      ? deferredComponent(async () => {
          const [loaded, rules] = await Promise.all([
            PUZZLE_LINK_SCREEN.load(),
            turnGames(),
          ]);
          return {
            default: () =>
              createComponent(loaded.PuzzleLinkScreen, { turnGames: rules }),
          };
        })
      : deferredComponent(async () => {
          const loaded = await PUZZLE_LINK_SCREEN.load();
          return {
            default: () =>
              createComponent(loaded.PuzzleLinkScreen, { turnGames }),
          };
        });
  return defineSubClient({
    name: 'puzzle-link',
    routes: [
      {
        path: PUZZLE_LINK_ROUTE,
        component: Screen,
      },
    ],
  });
}
