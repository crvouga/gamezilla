import { PUZZLE_LINK_ROUTE } from '@libs/game-puzzle-shared-ts/puzzle-link';
import { defineSubClient } from '@libs/sub-client-ts/client';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { createComponent } from 'solid-js';

const PuzzleLinkScreen = deferredComponent(
  () => import('./puzzle-link-screen'),
  'PuzzleLinkScreen'
);

export function createPuzzleLinkClient(turnGames: TurnGames) {
  return defineSubClient({
    name: 'puzzle-link',
    routes: [
      {
        path: PUZZLE_LINK_ROUTE,
        component: () => createComponent(PuzzleLinkScreen, { turnGames }),
      },
    ],
  });
}
