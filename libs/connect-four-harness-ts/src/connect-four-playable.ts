import { connectFourGameShared } from '@libs/connect-four-shared-ts/connect-four-game';
import type { PlayableGame } from '@libs/game-session-harness-ts/harness-game';
import { CONNECT_FOUR_FIXTURES } from './connect-four-fixtures';

export const CONNECT_FOUR_PLAYABLE: PlayableGame = {
  label: 'Connect Four',
  shared: connectFourGameShared,
  fixtures: {
    firstSideVictory: ['0', '1', '0', '1', '0', '1', '0'],
    firstSideVictoryLabels: ['1', '2', '1', '2', '1', '2', '1'],
    refusedOpenings: ['7', '-1', '00', 'a'],
    drawByRules: CONNECT_FOUR_FIXTURES.draw.map(String),
  },
};
