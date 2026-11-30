import type { SharedGameModule } from '@libs/spaces-shared-ts/game';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { puzzlePlayCmdNs, puzzlePlayEvtNs } from './play-messages';
import { puzzlePlayEventReducer, puzzlePlayInitialAttrs } from './play-reducer';
import { createPuzzlePlayCommandRouter } from './play-router';
import type { PuzzleGameLookup } from './puzzle-game-lookup';
import {
  puzzleReviewCmdNs,
  puzzleReviewCommandRouter,
  puzzleReviewEventReducer,
  puzzleReviewEvtNs,
} from './puzzle-review-selection';

export function puzzleGamesOf(games: TurnGames): PuzzleGameLookup {
  return (position) => {
    if (!games.games.some((game) => game.rules.recognizes(position)))
      return null;
    const positionRules = games.forPosition(position);
    const rules = games.turnsForPosition(position);
    const puzzles = games.capability(positionRules.id, 'puzzles');
    return puzzles === undefined || rules === undefined
      ? 'unoffered'
      : { rules, puzzles };
  };
}

export const PUZZLE_SESSIONS: SharedGameModule = {
  id: 'puzzle-session',
  bind: (games) => ({
    id: 'puzzle-session',
    commandRouters: [
      {
        namespace: puzzlePlayCmdNs,
        router: createPuzzlePlayCommandRouter(puzzleGamesOf(games)),
      },
      { namespace: puzzleReviewCmdNs, router: puzzleReviewCommandRouter },
    ],
    eventRouters: [
      { namespace: puzzlePlayEvtNs, router: puzzlePlayEventReducer },
      { namespace: puzzleReviewEvtNs, router: puzzleReviewEventReducer },
    ],
    initialState: puzzlePlayInitialAttrs,
    recoverEffects: () => [],
  }),
};
