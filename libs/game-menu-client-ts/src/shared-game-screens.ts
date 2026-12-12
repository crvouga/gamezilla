import { SHARED_MATCHMAKING_SCREEN } from '@libs/game-matchmaking-shared-ts/multiplayer-link';
import { PUZZLE_SCREEN } from '@libs/game-puzzle-client-ts/puzzle-screens';
import {
  VS_BOT_SCREEN,
  VS_HUMAN_SCREEN,
} from '@libs/game-session-shared-ts/game-session-state';
import { CLASSROOM_SCREEN } from '@libs/spaces-shared-ts/games';

export const SHARED_GAME_SCREEN = {
  cooperative: 'cooperative',
  puzzlePacksHome: 'puzzle-library',
  puzzleBuildHome: 'puzzle-build',
  puzzleHistoryHome: 'puzzle-history',
  puzzlesHome: PUZZLE_SCREEN.puzzle,
  puzzleStats: PUZZLE_SCREEN.stats,
  puzzleReview: PUZZLE_SCREEN.review,
  vsHuman: VS_HUMAN_SCREEN,
  vsBot: VS_BOT_SCREEN,
  matchmakingHome: SHARED_MATCHMAKING_SCREEN,
  historyHome: 'history',
  historyGames: 'game-history',
  settings: 'settings',
  classroom: CLASSROOM_SCREEN,
} as const;
