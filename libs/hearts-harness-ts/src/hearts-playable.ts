import type { PlayableGame } from '@libs/game-session-harness-ts/harness-game';
import { heartsGameShared } from '@libs/hearts-shared-ts/hearts-game';
import {
  KNOWN_DRAWS,
  KNOWN_HIDDEN,
  SOUTH_VICTORY,
  SOUTH_VICTORY_LABELS,
} from './hearts-known-match';
import { NORTH_ALONE, SOUTH_AND_NORTH_SHARE } from './hearts-shared-victories';

export const HEARTS_PLAYABLE: PlayableGame = {
  label: 'Hearts',
  shared: heartsGameShared,
  fixtures: {
    knownDeal: { draws: KNOWN_DRAWS, hidden: KNOWN_HIDDEN },
    firstSideVictory: SOUTH_VICTORY,
    firstSideVictoryLabels: SOUTH_VICTORY_LABELS,
    sharedVictories: { shared: SOUTH_AND_NORTH_SHARE, alone: NORTH_ALONE },
    refusedOpenings: ['2C', 'pass:white', 'commit:', ''],
  },
};
