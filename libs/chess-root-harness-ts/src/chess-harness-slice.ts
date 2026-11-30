import { CHESS_HARNESS_ACTIONS } from '@libs/chess-puzzle-harness-ts/chess-actions';
import { seedChessPuzzlesForHarness } from '@libs/chess-puzzle-harness-ts/chess-harness-seed';
import { nextPuzzleDifferent } from '@libs/chess-puzzle-harness-ts/chess-properties';
import type { HarnessSlice } from '@libs/harness-ts/slices';
import { changeGameSession } from './chess-game-session-board';
import { CHESS_MULTIPLAYER_BOARD_ACTIONS } from './chess-multiplayer-board';
import { focusChessScreen } from './chess-screen-reads';
import { setGameSessionParticipation } from './game-session-participation';

/**
 * Chess in a harness: the puzzle catalog, seeded. Its screens, its puzzles
 * and the loading of its Lichess file are the platform's, composed by
 * `gameSystem` from its registration.
 */
export const CHESS_HARNESS_SLICE: HarnessSlice = {
  name: 'game:chess',
  seedServer: seedChessPuzzlesForHarness,
  actions: [
    ...CHESS_HARNESS_ACTIONS,
    changeGameSession,
    ...CHESS_MULTIPLAYER_BOARD_ACTIONS,
    focusChessScreen,
    setGameSessionParticipation,
  ],
  properties: [nextPuzzleDifferent],
};
